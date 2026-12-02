/**
 * Runs the whole Stagely stack on this computer with no Docker and no admin rights:
 *   private Postgres 16 (.local/) → migrations → build → web + worker → opens the browser.
 *
 * Start it through `bash start-local.sh`, which first makes sure Node is available.
 *   --dev       hot reload (next dev + tsx watch) instead of a production build
 *   --reset     delete the local database and stored photos first
 *   --no-open   don't open the browser
 *
 * With no AI keys in .env, the app runs in mock mode: free placeholder furniture.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const require = createRequire(path.join(ROOT, "package.json"));

const LOCAL = path.join(ROOT, ".local");
const PG_DIR = path.join(LOCAL, "pg");
const PG_DATA = path.join(LOCAL, "pgdata");
const LOG_DIR = path.join(LOCAL, "logs");
const PID_FILE = path.join(LOCAL, "pids.json");
const PG_VERSION = "16.14.0-beta.17"; // @embedded-postgres/* binaries for Postgres 16, same major as docker-compose
const DB_NAME = "stagely";

const args = new Set(process.argv.slice(2));
const DEV = args.has("--dev");
const RESET = args.has("--reset");
const OPEN = !args.has("--no-open");
if (args.has("--help") || args.has("-h")) {
  console.log("Usage: bash start-local.sh [--dev] [--reset] [--no-open]");
  process.exit(0);
}

const tty = process.stdout.isTTY;
const bold = (s) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
const dim = (s) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
const red = (s) => (tty ? `\x1b[31m${s}\x1b[0m` : s);
const green = (s) => (tty ? `\x1b[32m${s}\x1b[0m` : s);
const step = (msg) => console.log(bold(`==> ${msg}`));

class Fatal extends Error {}
const fail = (msg) => {
  throw new Fatal(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mtime = (p) => {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};
const tail = (file, n = 25) => {
  try {
    return fs.readFileSync(file, "utf8").trimEnd().split("\n").slice(-n).join("\n");
  } catch {
    return "(no log)";
  }
};

// ---------------------------------------------------------------- processes

const children = []; // { name, child }
let shuttingDown = false;

function savePids() {
  const list = children.filter((c) => c.child.exitCode === null).map((c) => ({ name: c.name, pid: c.child.pid }));
  fs.writeFileSync(PID_FILE, JSON.stringify(list));
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

function commandOf(pid) {
  const r = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  return (r.stdout || "").trim();
}

/** Signals the child's whole process group (children run detached, so tsx/next helpers go too). */
function signal(pid, sig) {
  try {
    process.kill(-pid, sig);
  } catch {
    try {
      process.kill(pid, sig);
    } catch {}
  }
}

async function waitDead(pids, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (!pids.some(alive)) return true;
    await sleep(200);
  }
  return !pids.some(alive);
}

/** Stops anything a previous run left behind (e.g. the Terminal window was closed). */
async function stopLeftovers() {
  let old = [];
  try {
    old = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
  } catch {}
  try {
    const pgPid = Number(fs.readFileSync(path.join(PG_DATA, "postmaster.pid"), "utf8").split("\n")[0]);
    if (pgPid) old.push({ name: "postgres", pid: pgPid });
  } catch {}

  const ours = old.filter(({ pid }) => {
    if (!pid || pid === process.pid || !alive(pid)) return false;
    const cmd = commandOf(pid);
    return cmd.includes(ROOT) || /next-server|postgres/.test(cmd);
  });
  if (ours.length === 0) return;

  step("Stopping a previous Stagely run that was still going");
  const apps = ours.filter((p) => p.name !== "postgres").map((p) => p.pid);
  const dbs = ours.filter((p) => p.name === "postgres").map((p) => p.pid);
  apps.forEach((pid) => signal(pid, "SIGTERM"));
  if (!(await waitDead(apps, 15_000))) apps.forEach((pid) => signal(pid, "SIGKILL"));
  dbs.forEach((pid) => signal(pid, "SIGINT"));
  if (!(await waitDead(dbs, 15_000))) dbs.forEach((pid) => signal(pid, "SIGKILL"));
  fs.rmSync(PID_FILE, { force: true });
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (children.length) step("Stopping Stagely…");

  const apps = children.filter((c) => c.name !== "postgres" && c.child.exitCode === null).map((c) => c.child.pid);
  apps.forEach((pid) => signal(pid, "SIGTERM"));
  if (!(await waitDead(apps, 15_000))) apps.forEach((pid) => signal(pid, "SIGKILL"));

  const db = children.find((c) => c.name === "postgres" && c.child.exitCode === null);
  if (db) {
    signal(db.child.pid, "SIGINT"); // Postgres "fast" shutdown
    if (!(await waitDead([db.child.pid], 15_000))) signal(db.child.pid, "SIGKILL");
  }
  fs.rmSync(PID_FILE, { force: true });
  if (children.length) console.log("Stopped. Run `bash start-local.sh` to start again.");
  process.exit(code);
}

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => void shutdown(0));

/** Runs a command to completion. `quietLog` sends output to a log file instead of the screen. */
function run(cmd, cmdArgs, { env = process.env, quietLog } = {}) {
  let stdio = "inherit";
  let fd;
  if (quietLog) {
    fd = fs.openSync(quietLog, "a");
    stdio = ["ignore", fd, fd];
  }
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, env, stdio });
  if (fd !== undefined) fs.closeSync(fd);
  if (r.error) fail(`${path.basename(cmd)} could not start: ${r.error.message}`);
  if (r.status !== 0) {
    fail(`\`${path.basename(cmd)} ${cmdArgs.join(" ")}\` failed.` + (quietLog ? `\n${tail(quietLog)}` : ""));
  }
}

/** Worker logs are JSON lines; show a short readable version on screen (the log file keeps the JSON). */
function formatJsonLog(line) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return line;
  }
  if (!entry || typeof entry !== "object" || !entry.msg) return line;
  const { level, msg, err, time: _t, service: _s, workerId: _w, userId: _u, test: _x, ...rest } = entry;
  const extras = Object.entries(rest)
    .filter(([, v]) => v !== undefined && v !== null && typeof v !== "object")
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const errText = err ? ` — ${err.message ?? JSON.stringify(err)}` : "";
  const tag = level === "error" ? red("ERROR ") : level === "warn" ? "warn  " : "";
  return `${tag}${msg}${extras ? ` ${extras}` : ""}${errText}`;
}

/** Starts a long-running process in its own process group; its output is prefixed and logged. */
function launch(name, cmd, cmdArgs, { env, onScreen = true, format = (l) => l } = {}) {
  const logPath = path.join(LOG_DIR, `${name}.log`);
  const logStream = fs.createWriteStream(logPath, { flags: "a" });
  const child = spawn(cmd, cmdArgs, { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  children.push({ name, child });
  savePids();

  const prefix = dim(`[${name}]`.padEnd(10));
  let buffered = "";
  const onData = (chunk) => {
    logStream.write(chunk);
    if (!onScreen) return;
    buffered += chunk.toString("utf8");
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) console.log(`${prefix} ${format(line)}`);
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code, sig) => {
    logStream.end();
    if (!shuttingDown) {
      console.error(red(`\n${name} stopped unexpectedly (${sig ?? `exit code ${code}`}). Last lines of .local/logs/${name}.log:`));
      console.error(tail(logPath));
      void shutdown(1);
    }
  });
  return child;
}

// ---------------------------------------------------------------- helpers

function portFree(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(host ? { port, host } : { port });
  });
}

async function findPort(start, label) {
  for (let port = start; port < start + 20; port++) {
    if ((await portFree(port)) && (await portFree(port, "127.0.0.1"))) return port;
  }
  fail(`No free port for ${label} between ${start} and ${start + 19}.`);
}

function openBrowser(url) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  try {
    spawn(cmd, [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {}
}

function newestMtime(paths) {
  let newest = 0;
  const walk = (p) => {
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      return;
    }
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(p)) walk(path.join(p, entry));
    } else {
      newest = Math.max(newest, st.mtimeMs);
    }
  };
  paths.forEach((p) => walk(path.join(ROOT, p)));
  return newest;
}

// ---------------------------------------------------------------- steps

function ensureEnvFile() {
  const envPath = path.join(ROOT, ".env");
  const secret = randomBytes(32).toString("base64");
  if (!fs.existsSync(envPath)) {
    const example = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    fs.writeFileSync(envPath, example.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`));
    step("Created .env from .env.example (with a fresh BETTER_AUTH_SECRET)");
  } else {
    const text = fs.readFileSync(envPath, "utf8");
    const current = parseEnv(text).BETTER_AUTH_SECRET ?? "";
    if (current.length < 32) {
      const fixed = /^BETTER_AUTH_SECRET=.*$/m.test(text)
        ? text.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`)
        : `${text.trimEnd()}\nBETTER_AUTH_SECRET=${secret}\n`;
      fs.writeFileSync(envPath, fixed);
      step("Filled in BETTER_AUTH_SECRET in .env");
    }
  }
  return parseEnv(fs.readFileSync(envPath, "utf8"));
}

function ensureDependencies() {
  const stamp = path.join(ROOT, "node_modules", ".package-lock.json");
  const stale =
    !fs.existsSync(stamp) ||
    mtime(path.join(ROOT, "package.json")) > mtime(stamp) ||
    mtime(path.join(ROOT, "package-lock.json")) > mtime(stamp);
  if (!stale) return;
  step("Installing app dependencies (first run takes a minute or two)…");
  run(npmCmd(), ["install", "--no-audit", "--no-fund"]);
}

function npmCmd() {
  const besideNode = path.join(path.dirname(process.execPath), "npm");
  return fs.existsSync(besideNode) ? besideNode : "npm";
}

function postgresBinaries() {
  const pkg = `@embedded-postgres/${process.platform}-${process.arch}`;
  const supported = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"];
  if (!supported.includes(`${process.platform}-${process.arch}`)) {
    fail(`No bundled Postgres for ${process.platform}-${process.arch}. Use Docker instead: docker compose up -d --build`);
  }
  const bin = path.join(PG_DIR, "node_modules", pkg, "native", "bin");
  if (!fs.existsSync(path.join(bin, "postgres"))) {
    step("Downloading Postgres 16 into .local/ (one time only)…");
    fs.mkdirSync(PG_DIR, { recursive: true });
    fs.writeFileSync(path.join(PG_DIR, "package.json"), JSON.stringify({ private: true }, null, 2));
    run(npmCmd(), ["install", "--no-audit", "--no-fund", "--prefix", PG_DIR, `${pkg}@${PG_VERSION}`], {
      quietLog: path.join(LOG_DIR, "setup.log"),
    });
  }
  for (const name of ["initdb", "postgres", "pg_ctl"]) {
    try {
      fs.chmodSync(path.join(bin, name), 0o755);
    } catch {}
  }
  return { initdb: path.join(bin, "initdb"), postgres: path.join(bin, "postgres") };
}

async function startPostgres() {
  if (typeof process.getuid === "function" && process.getuid() === 0) {
    fail("Please run this as your normal user, not with sudo (Postgres refuses to run as root).");
  }
  const bins = postgresBinaries();

  if (!fs.existsSync(path.join(PG_DATA, "PG_VERSION"))) {
    step("Creating the local database…");
    fs.rmSync(PG_DATA, { recursive: true, force: true });
    run(bins.initdb, ["-D", PG_DATA, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C", "--no-instructions"], {
      quietLog: path.join(LOG_DIR, "setup.log"),
    });
  }

  const port = await findPort(Number(process.env.STAGELY_PG_PORT || 54329), "Postgres");
  const child = launch(
    "postgres",
    bins.postgres,
    ["-D", PG_DATA, "-p", String(port), "-c", "listen_addresses=localhost", "-c", "unix_socket_directories="],
    { env: { ...process.env, LC_ALL: "C" }, onScreen: false },
  );

  const postgres = require("postgres");
  const until = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null) fail(`Postgres didn't start.\n${tail(path.join(LOG_DIR, "postgres.log"))}`);
    const sql = postgres({ host: "localhost", port, user: "postgres", database: "postgres", max: 1, connect_timeout: 2, onnotice: () => {} });
    try {
      const rows = await sql`select 1 from pg_database where datname = ${DB_NAME}`;
      if (rows.length === 0) await sql.unsafe(`create database ${DB_NAME}`);
      await sql.end();
      break;
    } catch (err) {
      await sql.end({ timeout: 1 }).catch(() => {});
      if (Date.now() > until) fail(`Postgres didn't become ready: ${err.message}\n${tail(path.join(LOG_DIR, "postgres.log"))}`);
      await sleep(300);
    }
  }
  return `postgres://postgres@localhost:${port}/${DB_NAME}`;
}

function needsBuild(childEnv) {
  const buildId = path.join(ROOT, ".next", "BUILD_ID");
  if (!fs.existsSync(buildId)) return true;
  // NEXT_PUBLIC_* values are baked in at build time, so .env counts as a source file.
  const sources = newestMtime(["src", "public", "package-lock.json", "next.config.mjs", "postcss.config.mjs", "tsconfig.json", ".env"]);
  if (sources > mtime(buildId)) return true;
  // A build made for different public settings.
  const stampPath = path.join(ROOT, ".next", "stagely-public-env.json");
  const publicEnv = JSON.stringify(Object.fromEntries(Object.entries(childEnv).filter(([k]) => k.startsWith("NEXT_PUBLIC_")).sort()));
  return (fs.existsSync(stampPath) ? fs.readFileSync(stampPath, "utf8") : "") !== publicEnv;
}

async function waitForHealth(url, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (shuttingDown) return false;
    try {
      const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
}

// ---------------------------------------------------------------- main

async function main() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  await stopLeftovers();

  if (RESET) {
    step("Resetting: deleting the local database and stored photos");
    fs.rmSync(PG_DATA, { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, ".data"), { recursive: true, force: true });
  }

  const fileEnv = ensureEnvFile();
  ensureDependencies();

  const databaseUrl = await startPostgres();
  const webPort = await findPort(Number(process.env.PORT || 3000), "the web app");
  const appUrl = `http://localhost:${webPort}`;

  // Real environment variables win over .env, like in Next.js. The local database and URL always win.
  const merged = { ...fileEnv, ...process.env };
  const has = (k) => Boolean(merged[k] && String(merged[k]).trim());
  const overrides = { DATABASE_URL: databaseUrl, APP_URL: appUrl, PORT: String(webPort), NEXT_TELEMETRY_DISABLED: "1" };
  if (!has("IMAGE_PROVIDER") && !has("GEMINI_API_KEY") && !has("OPENAI_API_KEY")) overrides.IMAGE_PROVIDER = "mock";
  if (!has("VISION_PROVIDER") && !has("ANTHROPIC_API_KEY") && !has("GEMINI_API_KEY")) overrides.VISION_PROVIDER = "mock";
  const childEnv = { ...merged, ...overrides };
  delete childEnv.NODE_ENV; // next start/build set it themselves; the worker runs in development mode.

  step("Applying database migrations…");
  const tsx = require.resolve("tsx/cli");
  const next = require.resolve("next/dist/bin/next");
  run(process.execPath, [tsx, "scripts/migrate.ts"], { env: childEnv });

  if (!DEV && needsBuild(childEnv)) {
    step("Building the app (about a minute; only after code changes)…");
    run(process.execPath, [next, "build"], { env: childEnv });
    const publicEnv = JSON.stringify(Object.fromEntries(Object.entries(childEnv).filter(([k]) => k.startsWith("NEXT_PUBLIC_")).sort()));
    fs.writeFileSync(path.join(ROOT, ".next", "stagely-public-env.json"), publicEnv);
  }

  step(`Starting the ${DEV ? "dev server" : "web app"} and the staging worker…`);
  launch("worker", process.execPath, DEV ? [tsx, "watch", "src/worker/main.ts"] : [tsx, "src/worker/main.ts"], {
    env: childEnv,
    format: formatJsonLog,
  });
  launch("web", process.execPath, [next, DEV ? "dev" : "start", "-p", String(webPort)], { env: childEnv });

  if (!(await waitForHealth(appUrl, DEV ? 180_000 : 90_000))) {
    if (shuttingDown) return;
    fail(`The web app didn't come up. See .local/logs/web.log:\n${tail(path.join(LOG_DIR, "web.log"))}`);
  }

  const imageMode = overrides.IMAGE_PROVIDER === "mock" ? "mock (free placeholder furniture)" : childEnv.IMAGE_PROVIDER || "real AI";
  console.log(
    [
      "",
      green(bold(`  Stagely is running → ${appUrl}`)),
      "",
      `  Images:  ${imageMode}`,
      `  Vision:  ${overrides.VISION_PROVIDER === "mock" ? "mock" : childEnv.VISION_PROVIDER || "real AI"}`,
      overrides.IMAGE_PROVIDER === "mock" ? dim("  Add GEMINI_API_KEY (and ANTHROPIC_API_KEY) to .env, then restart, for real staging.") : null,
      "  Sign up with any email: you start with free credits. Logs are in .local/logs/.",
      bold("  Press Ctrl+C to stop."),
      "",
    ]
      .filter((l) => l !== null)
      .join("\n"),
  );
  if (OPEN) openBrowser(appUrl);
}

main().catch((err) => {
  console.error(red(`\n${err instanceof Fatal ? err.message : err?.stack || err}`));
  void shutdown(1);
});
