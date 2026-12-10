import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import fs from "node:fs";
import { handle } from "../src/auth.js";
import { resolve, extname, sep } from "node:path";
export function database(file) {
  const sqlite = new DatabaseSync(file);
  sqlite.exec("PRAGMA journal_mode=WAL");
  sqlite.exec(
    fs.readFileSync(
      new URL("../drizzle/0000_lostlink.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    fs.readFileSync(
      new URL("../drizzle/0001_community.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    fs.readFileSync(
      new URL("../drizzle/0002_email_accounts.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    sqlite.exec(
      "CREATE TABLE IF NOT EXISTS local_migrations(tag TEXT PRIMARY KEY)",
    );
    if (
      !sqlite
        .prepare("SELECT tag FROM local_migrations WHERE tag=?")
        .get("0003_usernames")
    ) {
      if (
        !sqlite
          .prepare(
            "SELECT name FROM pragma_table_info('accounts') WHERE name='username'",
          )
          .get()
      )
        sqlite.exec(
          fs.readFileSync(
            new URL("../drizzle/0003_usernames.sql", import.meta.url),
            "utf8",
          ),
        );
      sqlite
        .prepare("INSERT INTO local_migrations(tag) VALUES(?)")
        .run("0003_usernames");
    }
    sqlite.exec("COMMIT");
  } catch (e) {
    sqlite.exec("ROLLBACK");
    throw e;
  }
  return {
    close: () => sqlite.close(),
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            all: () => ({ results: stmt.all(...args) }),
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === new URL("file://" + resolve(process.argv[1])).href
) {
  let DB;
  if (
    process.env.RENDER ||
    process.env.RENDER_EXTERNAL_URL ||
    process.env.TURSO_DATABASE_URL
  ) {
    if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)
      throw Error(
        "Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for persistent storage.",
      );
    const { tursoDatabase } = await import("./turso.js");
    DB = await tursoDatabase({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  } else {
    const dataDir = process.env.DATA_DIR || ".data";
    fs.mkdirSync(dataDir, { recursive: true });
    DB = database(resolve(dataDir, "lostlink.sqlite"));
  }
  const root = resolve("web");
  const server = createServer(async (req, res) => {
    try {
      const origin =
        process.env.PUBLIC_ORIGIN ||
        process.env.RENDER_EXTERNAL_URL ||
        (process.env.RAILWAY_PUBLIC_DOMAIN
          ? "https://" + process.env.RAILWAY_PUBLIC_DOMAIN
          : "http://" + req.headers.host);
      const url = new URL(req.url, origin);
      if (url.pathname.startsWith("/api/")) {
        let size = 0,
          bytes = [];
        for await (const part of req) {
          size += part.length;
          if (size > 550000) {
            res.writeHead(413);
            res.end();
            return;
          }
          bytes.push(part);
        }
        const input = new Request(url, {
          method: req.method,
          headers: req.headers,
          ...(req.method === "POST" ? { body: Buffer.concat(bytes) } : {}),
        });
        const output = await handle(
          input,
          {
            DB,
            OPENAI_API_KEY: process.env.OPENAI_API_KEY,
            OPENAI_MODEL: process.env.OPENAI_MODEL,
          },
          { ip: req.socket.remoteAddress },
        );
        res.writeHead(output.status, Object.fromEntries(output.headers));
        res.end(Buffer.from(await output.arrayBuffer()));
        return;
      }
      if (
        url.pathname === "/LostLink-source.zip" &&
        fs.existsSync("dist/LostLink-source.zip")
      ) {
        res.setHeader("Content-Type", "application/zip");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="LostLink-source.zip"',
        );
        fs.createReadStream("dist/LostLink-source.zip").pipe(res);
        return;
      }
      const p = resolve(
        root,
        "." + (url.pathname === "/" ? "/index.html" : url.pathname),
      );
      if (
        !p.startsWith(root + sep) ||
        !fs.existsSync(p) ||
        !fs.statSync(p).isFile()
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".webp": "image/webp",
        }[extname(p)] || "application/octet-stream",
      );
      fs.createReadStream(p).pipe(res);
    } catch {
      res.writeHead(500);
      res.end("Unable to complete request.");
    }
  });
  const flag = (name) =>
    process.argv.includes(name)
      ? process.argv[process.argv.indexOf(name) + 1]
      : null;
  server.listen(
    Number(flag("--port") || process.env.PORT || 5173),
    flag("--host") || process.env.HOST || "127.0.0.1",
    () => console.log("LostLink listening on port " + server.address().port),
  );
}
