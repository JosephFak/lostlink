import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { reports } from "../src/catalog.js";
import { retrieve } from "../src/search.js";
const server = new McpServer({ name: "lostlink-found-desk", version: "1.0.0" });
const output = (value) => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});
server.registerTool(
  "search_found_reports",
  {
    description:
      "Search the synthetic demo catalog. Returns candidates with source quotes, a follow-up, or no match.",
    inputSchema: { description: z.string().min(2).max(500) },
  },
  async ({ description }) => output(retrieve(description, reports)),
);
server.registerTool(
  "get_found_report",
  {
    description: "Read the original synthetic found report by ID.",
    inputSchema: { id: z.string().min(1).max(80) },
  },
  async ({ id }) => {
    const r = reports.find((x) => x.id === id);
    return r
      ? output(r)
      : { isError: true, ...output({ error: "Unknown report." }) };
  },
);
await server.connect(new StdioServerTransport());
