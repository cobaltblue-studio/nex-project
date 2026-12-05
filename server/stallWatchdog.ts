import { Worker } from "node:worker_threads";
import type { NextFunction, Request, Response } from "express";

/**
 * 2026-12-06 01:42–02:00 KST the process pinned CPU and stopped answering (even static files)
 * without logging anything. If the event loop stops turning for STALL_MS, a worker thread writes
 * the last request starts straight to stderr (fd 2 — console would wait on the blocked main
 * thread) and SIGKILLs the process so Railway's on-failure restart brings it back.
 */
const SLOTS = 16;
const SLOT_BYTES = 200;

export function startStallWatchdog(stallMs = Number(process.env.STALL_WATCHDOG_MS ?? 30_000)) {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  const ring = new Uint8Array(new SharedArrayBuffer(SLOTS * SLOT_BYTES));
  const cursor = new Int32Array(new SharedArrayBuffer(4));
  setInterval(() => Atomics.add(beat, 0, 1), 1000).unref();

  const worker = new Worker(
    `
    const { workerData: { beat, ring, cursor, stallMs, slots, slotBytes } } = require("node:worker_threads");
    const fs = require("node:fs");
    let last = Atomics.load(beat, 0), since = Date.now();
    setInterval(() => {
      const now = Atomics.load(beat, 0);
      if (now !== last) { last = now; since = Date.now(); return; }
      if (Date.now() - since < stallMs) return;
      const c = Atomics.load(cursor, 0), lines = [];
      for (let i = 1; i <= slots; i++) {
        const s = ((c - i) % slots + slots) % slots;
        const t = Buffer.from(ring.subarray(s * slotBytes, (s + 1) * slotBytes)).toString().replace(/\\0+$/, "");
        if (t) lines.push("  " + t);
      }
      fs.writeSync(2, "[stall-watchdog] event loop stuck " + (Date.now() - since) + "ms; last requests (newest first):\\n" + lines.join("\\n") + "\\n");
      process.kill(process.pid, "SIGKILL");
    }, 1000);
    `,
    { eval: true, execArgv: [], workerData: { beat, ring, cursor, stallMs, slots: SLOTS, slotBytes: SLOT_BYTES } },
  );
  worker.unref();

  return function recordRequestStart(req: Request, _res: Response, next: NextFunction) {
    const slot = Atomics.add(cursor, 0, 1) % SLOTS;
    const line = Buffer.from(`${new Date().toISOString()} ${req.method} ${req.originalUrl} ${req.get("user-agent") ?? ""}`).subarray(0, SLOT_BYTES);
    ring.fill(0, slot * SLOT_BYTES, (slot + 1) * SLOT_BYTES);
    ring.set(line, slot * SLOT_BYTES);
    next();
  };
}
