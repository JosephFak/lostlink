const photo =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiqKKK+aPjz//Z";
import test from "node:test";
import assert from "node:assert/strict";
import { api } from "../src/api.js";
import { database } from "../scripts/local.js";
test("two authenticated members arrange a pickup and a third cannot read or reply", async () => {
  const db = database(":memory:");
  const call = (who, path, data) =>
    api(
      new Request(
        "https://desk.test/api/" + path,
        data
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            }
          : {},
      ),
      { DB: db },
      who,
    );
  try {
    await call("alice", "profile", { name: "Alice" });
    await call("bob", "profile", { name: "Bob" });
    const inserted = await call("alice", "reports", {
      shareWithMembers: true,
      title: "Violet wool scarf",
      description: "A violet wool scarf with stars.",
      date: "2025-01-01",
      location: "Station door",
      category: "Accessories",
      photo,
    });
    assert.equal(inserted.status, 201);
    const listing = await inserted.json();
    const found = (await (await call("bob", "reports")).json()).find(
      (r) => r.id === listing.id,
    );
    assert.equal(found.mine, false);
    assert.equal(found.finder, "Alice");
    const img = await call("bob", found.photoUrl.slice(5));
    assert.equal(img.headers.get("Content-Type"), "image/jpeg");
    assert.ok((await img.arrayBuffer()).byteLength > 100);
    const search = await (
      await call("bob", "search", { query: "violet wool scarf" })
    ).json();
    assert.equal(search.result.candidates[0].id, listing.id);
    const initial = {
      listing: listing.id,
      body: "Could we meet at the station desk?",
      nonce: crypto.randomUUID(),
    };
    assert.equal((await call("alice", "message", initial)).status, 400);
    const thread = (await (await call("bob", "message", initial)).json())
      .thread;
    await call("bob", "message", initial);
    assert.equal(
      (await (await call("alice", "thread/" + thread)).json()).length,
      1,
    );
    assert.equal((await (await call("alice", "inbox")).json())[0].name, "Bob");
    await call("alice", "message", {
      thread,
      body: "Yes, at noon.",
      nonce: crypto.randomUUID(),
    });
    assert.equal(
      (await (await call("bob", "thread/" + thread)).json())[1].body,
      "Yes, at noon.",
    );
    assert.equal((await call("eve", "thread/" + thread)).status, 404);
    assert.equal(
      (
        await call("eve", "message", {
          thread,
          body: "test",
          nonce: crypto.randomUUID(),
        })
      ).status,
      404,
    );
    assert.equal(
      (await call("eve", "update-photo", { listing: listing.id, photo }))
        .status,
      404,
    );
    assert.equal(
      (await call("alice", "update-photo", { listing: listing.id, photo }))
        .status,
      200,
    );
    assert.equal(
      (
        await call("alice", "update-photo", {
          listing: listing.id,
          photo: "data:text/html,hello",
        })
      ).status,
      400,
    );
    const legacy = { ...listing, id: "legacy", photoUrl: null };
    db.prepare("INSERT INTO records(owner,kind,id,payload) VALUES(?,?,?,?)")
      .bind("alice", "report", "legacy", JSON.stringify(legacy))
      .run();
    assert.equal(
      (await (await call("bob", "reports")).json()).some(
        (r) => r.id === "legacy",
      ),
      false,
    );
    assert.equal(
      (await call("alice", "share", { listing: "legacy" })).status,
      201,
    );
    assert.equal(
      (await (await call("bob", "reports")).json()).some(
        (r) => r.id === "legacy",
      ),
      true,
    );
  } finally {
    db.close();
  }
});
