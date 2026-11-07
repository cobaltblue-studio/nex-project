import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { staticCompression } from "../server/compression";

test("compresses sizeable text responses when the client accepts gzip", async () => {
  const app = express();
  app.use(staticCompression);
  app.get("/asset.js", (_req, res) => {
    res.type("application/javascript").send("const message = 'nex';\n".repeat(400));
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const response = await fetch(`http://127.0.0.1:${address.port}/asset.js`, {
      headers: { "accept-encoding": "gzip" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-encoding"), "gzip");
    assert.match(response.headers.get("vary") || "", /Accept-Encoding/i);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
