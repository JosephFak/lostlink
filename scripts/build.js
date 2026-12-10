import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
const assets = {};
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".webp": "image/webp",
  ".zip": "application/zip",
};
function add(key, file) {
  assets[key] = {
    mime: mime[path.extname(file)],
    data: fs.readFileSync(file).toString("base64"),
  };
}
function load(dir) {
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    if (fs.statSync(f).isDirectory()) load(f);
    else add("/" + path.relative("web", f), f);
  }
}
load("web");
execFileSync("python3", ["scripts/source.py"]);
add("/LostLink-source.zip", "dist/LostLink-source.zip");
fs.mkdirSync("dist/.openai", { recursive: true });
fs.copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
await build({
  entryPoints: ["src/worker.js"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "web-assets",
      setup(b) {
        b.onResolve({ filter: /^lostlink:assets$/ }, () => ({
          path: "bundle",
          namespace: "assets",
        }));
        b.onLoad({ filter: /.*/, namespace: "assets" }, () => ({
          contents: JSON.stringify(assets),
          loader: "json",
        }));
      },
    },
  ],
});
