import fs from "node:fs";
import { reports } from "../src/catalog.js";
import { retrieve, words } from "../src/search.js";
const cases = JSON.parse(
  fs.readFileSync(
    new URL(
      process.argv[2] === "challenge" ? "challenge.json" : "cases.json",
      import.meta.url,
    ),
  ),
);
function baseline(q) {
  const tokens = words(q);
  const sorted = reports
    .map((r) => ({
      r,
      n: words(r.title).filter((t) => tokens.includes(t)).length,
    }))
    .sort((a, b) => b.n - a.n);
  return sorted[0].n ? sorted[0].r.id : "none";
}
const rows = cases.map(([query, expected]) => {
  const res = retrieve(query, reports);
  return {
    query,
    expected,
    baseline: baseline(query),
    actual: res.candidates[0]?.id || res.state,
    grounded: res.candidates.every((c) =>
      reports.some((r) => r.id === c.id && r.description === c.quote),
    ),
  };
});
console.log(
  JSON.stringify(
    {
      size: rows.length,
      baselineCorrect: rows.filter((r) => r.baseline === r.expected).length,
      retrievalCorrect: rows.filter((r) => r.actual === r.expected).length,
      grounded: rows.every((r) => r.grounded),
      rows,
    },
    null,
    2,
  ),
);
