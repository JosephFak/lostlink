import fs from "node:fs";
import { createClient } from "@libsql/client";
export async function tursoDatabase(config) {
  const client = createClient(config);
  try {
    const tx = await client.transaction("write");
    try {
      const migrationDir = new URL("../drizzle/", import.meta.url);
      await tx.execute(
        "CREATE TABLE IF NOT EXISTS local_migrations(tag TEXT PRIMARY KEY)",
      );
      for (const file of fs
        .readdirSync(migrationDir)
        .filter((f) => f.endsWith(".sql"))
        .sort()) {
        const tag = file.slice(0, -4);
        if (
          (
            await tx.execute({
              sql: "SELECT tag FROM local_migrations WHERE tag=?",
              args: [tag],
            })
          ).rows.length
        )
          continue;
        const alreadyHasUsername =
          tag === "0003_usernames" &&
          (
            await tx.execute(
              "SELECT name FROM pragma_table_info('accounts') WHERE name='username'",
            )
          ).rows.length;
        if (!alreadyHasUsername)
          await tx.executeMultiple(
            fs.readFileSync(new URL(file, migrationDir), "utf8"),
          );
        await tx.execute({
          sql: "INSERT INTO local_migrations(tag) VALUES(?)",
          args: [tag],
        });
      }
      await tx.commit();
    } finally {
      tx.close();
    }
  } catch (e) {
    client.close();
    throw e;
  }
  return {
    close: () => client.close(),
    prepare(sql) {
      return {
        bind(...args) {
          const execute = () => client.execute({ sql, args });
          return {
            all: async () => ({ results: (await execute()).rows }),
            first: async () => (await execute()).rows[0] || null,
            run: async () => ({
              meta: { changes: (await execute()).rowsAffected },
            }),
          };
        },
      };
    },
  };
}
