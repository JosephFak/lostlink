import {
  communityGet,
  communityPost,
  visibleReports,
  publish,
} from "./community.js";
import { reports, categories } from "./catalog.js";
import { retrieve } from "./search.js";
import { Repository } from "./store.js";
import { explain } from "./model.js";
const json = (o, status = 200) =>
  Response.json(o, { status, headers: { "Cache-Control": "no-store" } });
function field(o, k, max, min = 1) {
  if (
    typeof o[k] !== "string" ||
    o[k].trim().length < min ||
    o[k].trim().length > max
  )
    throw new Error(
      "Please check " + k + " (" + min + "–" + max + " characters).",
    );
  return o[k].trim();
}
export async function api(req, env, owner) {
  if (!owner)
    return json({ error: "Sign in to open your LostLink desk." }, 401);
  const path = new URL(req.url).pathname,
    repo = new Repository(env.DB, owner);
  if (req.method === "GET") {
    if (path === "/api/reports")
      return json(
        [...(await visibleReports(repo)), ...reports].sort(
          (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
        ),
      );
    if (path === "/api/cases")
      return json(
        (await repo.list("case")).sort((a, b) =>
          b.updated.localeCompare(a.updated),
        ),
      );
    return (
      (await communityGet(path, repo)) ||
      json({ error: "Unknown endpoint." }, 404)
    );
  }
  if (req.method !== "POST") return json({ error: "Unsupported method." }, 405);
  if (
    req.headers.get("Origin") &&
    req.headers.get("Origin") !== new URL(req.url).origin
  )
    return json({ error: "Invalid origin." }, 403);
  if (!req.headers.get("Content-Type")?.includes("application/json"))
    return json({ error: "Expected JSON." }, 415);
  const raw = await req.text();
  if (
    raw.length >
    (["/api/reports", "/api/update-photo"].includes(path) ? 550000 : 4000)
  )
    return json({ error: "Request too large." }, 413);
  let b;
  try {
    b = JSON.parse(raw);
    if (!b || Array.isArray(b) || typeof b !== "object") throw Error();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  if (path === "/api/reports") {
    let row;
    try {
      row = {
        id: "LL-" + id,
        title: field(b, "title", 70, 3),
        category: field(b, "category", 32),
        location: field(b, "location", 80, 2),
        description: field(b, "description", 450, 10),
        date: field(b, "date", 10),
        image: null,
        example: false,
      };
      if (
        !categories.includes(row.category) ||
        !/^\d{4}-\d\d-\d\d$/.test(row.date) ||
        new Date(row.date).toISOString().slice(0, 10) !== row.date ||
        row.date > now.slice(0, 10)
      )
        throw Error("Choose a valid category and a date through today.");
    } catch (e) {
      return json({ error: e.message }, 400);
    }
    return b.shareWithMembers === true
      ? publish(repo, row, b.photo)
      : json(await repo.insert("report", row), 201);
  }
  if (path !== "/api/search")
    return (
      (await communityPost(path, b, repo)) ||
      json({ error: "Unknown endpoint." }, 404)
    );
  let query;
  try {
    query = field(b, "query", 500, 2);
  } catch (e) {
    return json({ error: e.message }, 400);
  }
  const previous = b.caseId ? await repo.get("case", String(b.caseId)) : null;
  if (b.caseId && !previous) return json({ error: "Search not found." }, 404);
  if (
    previous &&
    (previous.revision !== b.revision || previous.result.state !== "clarify")
  )
    return json(
      { error: "This search has changed. Reopen it from My searches." },
      409,
    );
  if (previous?.turns.length >= 6)
    return json(
      { error: "Start a fresh search with the details you remember." },
      400,
    );
  const turns = [...(previous?.turns || []), query],
    combined = turns.join(" ");
  const started = Date.now();
  const result = await explain(
    retrieve(combined, [...reports, ...(await visibleReports(repo))]),
    combined,
    env,
  );
  const row = {
    id: previous?.id || id,
    turns,
    result,
    updated: now,
    trace: {
      retrievalMs: Date.now() - started,
      engine: result.engine || "grounded-retrieval",
      sourceIds: result.candidates.map((c) => c.id),
    },
  };
  if (previous) {
    if (!(await repo.replace("case", row, previous.revision)))
      return json({ error: "Search was updated in another tab." }, 409);
    return json({ ...row, revision: previous.revision + 1 });
  }
  return json(await repo.insert("case", row), 201);
}
