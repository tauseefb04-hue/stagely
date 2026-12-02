import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalStorage, verifyLocal } from "@/lib/storage/local";
import { assertSafeKey } from "@/lib/storage/types";

const SECRET = "x".repeat(40);

describe("storage keys", () => {
  it("rejects traversal and odd characters", () => {
    expect(() => assertSafeKey("u/abc/photos/p1/original.jpg")).not.toThrow();
    expect(() => assertSafeKey("../etc/passwd")).toThrow();
    expect(() => assertSafeKey("u/../../x")).toThrow();
    expect(() => assertSafeKey("/abs/path")).toThrow();
    expect(() => assertSafeKey("u/a b.jpg")).toThrow();
  });
});

describe("LocalStorage", () => {
  it("round-trips files and signs URLs that verify", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "stagely-"));
    const s = new LocalStorage(dir, SECRET, "");
    await s.put("u/1/a.jpg", Buffer.from("hello"));
    expect((await s.get("u/1/a.jpg")).toString()).toBe("hello");
    expect(await s.size("u/1/a.jpg")).toBe(5);
    expect(await s.size("u/1/missing.jpg")).toBeNull();

    const url = new URL(await s.getReadUrl("u/1/a.jpg", { downloadName: "file.jpg" }), "http://x");
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig")!;
    expect(url.pathname).toBe("/api/storage/local/u/1/a.jpg");
    expect(verifyLocal(SECRET, "get", "u/1/a.jpg", exp, sig, "file.jpg")).toBe(true);
    // Wrong op, key, download name or secret must fail.
    expect(verifyLocal(SECRET, "put", "u/1/a.jpg", exp, sig, "file.jpg")).toBe(false);
    expect(verifyLocal(SECRET, "get", "u/2/a.jpg", exp, sig, "file.jpg")).toBe(false);
    expect(verifyLocal(SECRET, "get", "u/1/a.jpg", exp, sig)).toBe(false);
    expect(verifyLocal("y".repeat(40), "get", "u/1/a.jpg", exp, sig, "file.jpg")).toBe(false);
    // Expired.
    expect(verifyLocal(SECRET, "get", "u/1/a.jpg", Math.floor(Date.now() / 1000) - 1, sig)).toBe(false);

    // Stable between calls (so polling doesn't re-download images).
    expect(await s.getReadUrl("u/1/a.jpg")).toBe(await s.getReadUrl("u/1/a.jpg"));
  });
});
