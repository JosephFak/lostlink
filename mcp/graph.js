import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
const state = Annotation.Root({
  description: Annotation(),
  result: Annotation(),
  sources: Annotation(),
});
const client = new Client({ name: "lostlink-graph", version: "1.0.0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./server.js", import.meta.url))],
  }),
);
async function tool(name, args) {
  const res = await client.callTool({ name, arguments: args });
  if (res.isError) throw Error("Source lookup failed");
  return JSON.parse(res.content[0].text);
}
try {
  const workflow = new StateGraph(state)
    .addNode("retrieve", async (s) => ({
      result: await tool("search_found_reports", {
        description: s.description,
      }),
    }))
    .addNode("verify_sources", async (s) => {
      const sources = [];
      for (const candidate of s.result.candidates) {
        const source = await tool("get_found_report", { id: candidate.id });
        if (source.description !== candidate.quote)
          throw Error("Evidence mismatch");
        sources.push(source.id);
      }
      return { sources };
    })
    .addEdge(START, "retrieve")
    .addConditionalEdges("retrieve", (s) =>
      s.result.state === "matches" ? "verify_sources" : END,
    )
    .addEdge("verify_sources", END)
    .compile();
  const run = await workflow.invoke(
    {
      description: process.argv.slice(2).join(" ") || "olive headset",
      sources: [],
    },
    { runName: "LostLink MCP source verification" },
  );
  console.log(JSON.stringify(run, null, 2));
} finally {
  await client.close();
}
