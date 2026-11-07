import test from "node:test";
import assert from "node:assert/strict";
import { trailingSlashRedirect } from "../server/static";

function invoke(method: string, path: string, originalUrl: string) {
  const result = { next: false, status: 0, location: "" };
  const req = { method, path, originalUrl, url: originalUrl } as any;
  const res = { redirect(status: number, location: string) { result.status = status; result.location = location; } } as any;
  trailingSlashRedirect(req, res, () => { result.next = true; });
  return result;
}

test("redirects trailing-slash document URLs to the canonical clean path", () => {
  assert.deepEqual(invoke("GET", "/music/", "/music/?source=test"), {
    next: false,
    status: 301,
    location: "/music?source=test",
  });
  assert.equal(invoke("GET", "/", "/").next, true);
  assert.equal(invoke("POST", "/api/test/", "/api/test/").next, true);
});
