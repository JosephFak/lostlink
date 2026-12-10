import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tursoDatabase } from "../scripts/turso.js";
import { handle } from "../src/auth.js";
test("libSQL adapter reopens a populated database and preserves account, session and photo", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lostlink-libsql-")),
    config = { url: "file:" + path.join(dir, "db") };
  let db = await tursoDatabase(config);
  try {
    const r = await handle(
      new Request("https://desk.test/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "test@example.test",
          username: "test_handle",
          password: crypto.randomUUID(),
        }),
      }),
      { DB: db },
    );
    assert.equal(r.status, 200);
    const cookie = r.headers.get("Set-Cookie").split(";")[0];
    await db
      .prepare("INSERT INTO listings(id,owner,payload,photo) VALUES(?,?,?,?)")
      .bind("test", "one", "{}", new Uint8Array([1, 2, 3]).buffer)
      .run();
    db.close();
    db = await tursoDatabase(config);
    const req = (p) =>
      new Request("https://desk.test/api/" + p, {
        headers: { Cookie: cookie },
      });
    assert.equal(
      (await (await handle(req("auth/me"), { DB: db })).json()).username,
      "test_handle",
    );
    assert.deepEqual(
      [
        ...new Uint8Array(
          await (await handle(req("photo/test"), { DB: db })).arrayBuffer(),
        ),
      ],
      [1, 2, 3],
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
