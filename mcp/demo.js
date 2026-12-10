import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const client = new Client({ name: "lostlink-demo", version: "1.0.0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./server.js", import.meta.url))],
  }),
);
try {
  const names = (await client.listTools()).tools.map((t) => t.name);
  const found = JSON.parse(
    (
      await client.callTool({
        name: "search_found_reports",
        arguments: { description: "navy bag with cream handles" },
      })
    ).content[0].text,
  );
  const report = JSON.parse(
    (
      await client.callTool({
        name: "get_found_report",
        arguments: { id: found.candidates[0].id },
      })
    ).content[0].text,
  );
  assert.equal(report.description, found.candidates[0].quote);
  console.log(
    JSON.stringify(
      { tools: names, match: found.candidates[0], source: report },
      null,
      2,
    ),
  );
} finally {
  await client.close();
}
