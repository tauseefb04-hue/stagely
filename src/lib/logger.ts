type Level = "debug" | "info" | "warn" | "error";
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = (process.env.LOG_LEVEL as Level | undefined) ?? "info";

export type Logger = {
  [K in Level]: (msg: string, fields?: Record<string, unknown>) => void;
} & { child: (fields: Record<string, unknown>) => Logger };

function serialize(v: unknown): unknown {
  if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack };
  return v;
}

/** Minimal structured JSON logger (one line per event; plays well with any log drain). */
export function createLogger(base: Record<string, unknown> = {}): Logger {
  const log =
    (level: Level) =>
    (msg: string, fields: Record<string, unknown> = {}) => {
      if (order[level] < order[minLevel]) return;
      const entry: Record<string, unknown> = { level, time: new Date().toISOString(), msg, ...base };
      for (const [k, v] of Object.entries(fields)) entry[k] = serialize(v);
      const line = JSON.stringify(entry);
      if (level === "error" || level === "warn") console.error(line);
      else console.log(line);
    };
  return {
    debug: log("debug"),
    info: log("info"),
    warn: log("warn"),
    error: log("error"),
    child: (fields) => createLogger({ ...base, ...fields }),
  };
}

export const logger = createLogger();
