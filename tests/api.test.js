import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { database } from "../scripts/local.js";
import { api } from "../src/api.js";
import { explain } from "../src/model.js";
import { retrieve } from "../src/search.js";
import { reports } from "../src/catalog.js";
function client(DB, owner = "alice") {
  return async (route, data) => {
    const req = new Request(
      "http://test/api/" + route,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    const r = await api(req, { DB }, owner);
    return { status: r.status, body: await r.json() };
  };
}
test("clarification survives restart, resumes once, and cites the exact report", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lostlink-"));
  const f = path.join(dir, "test.db");
  let db = database(f);
  try {
    let c = client(db);
    const initial = (await c("search", { query: "lost a tote" })).body;
    assert.equal(initial.result.state, "clarify");
    db.close();
    db = database(f);
    c = client(db);
    const prev = (await c("cases")).body[0];
    assert.equal(prev.id, initial.id);
    const payload = {
      caseId: prev.id,
      revision: prev.revision,
      query: "navy with cream handles",
    };
    const out = await c("search", payload);
    assert.equal(out.body.result.candidates[0].id, "LL-1042");
    assert.equal(out.body.result.candidates[0].quote, reports[0].description);
    assert.equal((await c("search", payload)).status, 409);
    assert.equal((await client(db, "bob")("search", payload)).status, 404);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true });
  }
});
test("shared intake, new-item retrieval, missing detail, bad inputs and no match", async () => {
  const db = database(":memory:");
  try {
    const c = client(db),
      other = client(db, "bob");
    const row = {
      shareWithMembers: true,
      title: "Blue wool scarf",
      category: "Accessories",
      date: "2025-09-16",
      location: "Library steps",
      description: "A blue wool scarf with a hand-sewn patch.",
    };
    const saved = await c("reports", row);
    assert.equal(saved.status, 201);
    assert.equal(
      (await c("search", { query: "blue wool scarf" })).body.result
        .candidates[0].id,
      saved.body.id,
    );
    assert.equal((await other("reports")).body.length, reports.length + 1);
    assert.equal(
      (await c("reports", { ...row, date: "2025-02-31" })).status,
      400,
    );
    assert.equal(
      (await c("search", { query: "purple violin" })).body.result.state,
      "none",
    );
    assert.equal((await c("search", { query: "x" })).status, 400);
    assert.equal((await client(db, "")("cases")).status, 401);
  } finally {
    db.close();
  }
});
test("provider loop validates tool source, exact quote, and falls back on failure", async () => {
  const r = retrieve("navy tote", reports),
    source = r.candidates[0];
  const stub = (quote) => {
    let i = 0;
    return async () =>
      Response.json(
        i++
          ? {
              output: [
                {
                  content: [
                    {
                      type: "output_text",
                      text: JSON.stringify({ id: source.id, quote }),
                    },
                  ],
                },
              ],
            }
          : {
              output: [
                {
                  type: "function_call",
                  name: "get_found_report",
                  arguments: JSON.stringify({ id: source.id }),
                  call_id: "call1",
                },
              ],
            },
      );
  };
  const env = { OPENAI_API_KEY: "test" };
  assert.equal(
    (await explain(r, "navy tote", env, stub(source.quote))).engine,
    "model-verified",
  );
  assert.equal(
    (await explain(r, "navy tote", env, stub("unsupported claim"))).engine,
    "retrieval-fallback",
  );
  assert.equal(
    (
      await explain(r, "navy tote", env, async () => {
        throw Error();
      })
    ).engine,
    "retrieval-fallback",
  );
});
