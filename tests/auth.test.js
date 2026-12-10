import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../src/auth.js";
import { database } from "../scripts/local.js";
const site = "https://lostlink.test";
function request(db, path, data, cookie = "", trust = {}, origin = site) {
  return handle(
    new Request(site + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    }),
    { DB: db },
    trust,
  );
}
const cookie = (r) => r.headers.get("Set-Cookie").split(";")[0];
test("registration, password login, sign-out and one-time recovery govern every private API", async () => {
  const db = database(":memory:");
  try {
    const creds = {
      email: " Person@Gmail.com ",
      username: "CityFinder",
      password: crypto.randomUUID(),
    };
    const anonymous = await request(db, "inbox");
    assert.equal(anonymous.status, 401);
    const r = await request(db, "auth/register", creds);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("Set-Cookie"), /HttpOnly.*Secure/);
    const session = cookie(r);
    const { recoveryCode } = await r.json();
    assert.match(recoveryCode, /^[0-9a-f]{40}$/);
    assert.equal(
      (
        await request(db, "auth/register", {
          ...creds,
          email: "two@example.test",
          username: "cityfinder",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(db, "auth/register", {
          ...creds,
          email: "two@example.test",
          username: "",
        })
      ).status,
      400,
    );
    assert.equal(
      (await (await request(db, "auth/me", null, session)).json()).email,
      "person@gmail.com",
    );
    assert.equal((await request(db, "auth/register", creds)).status, 409);
    assert.equal(
      (
        await request(db, "auth/login", {
          ...creds,
          password: "another-password",
        })
      ).status,
      401,
    );
    assert.equal(
      (await request(db, "profile", { name: "Person" }, session)).status,
      200,
    );
    assert.equal(
      (
        await request(
          db,
          "auth/logout",
          {},
          session,
          {},
          "https://outside.test",
        )
      ).status,
      403,
    );
    await request(db, "auth/logout", {}, session);
    assert.equal((await request(db, "profile", null, session)).status, 401);
    const returned = cookie(await request(db, "auth/login", creds));
    assert.equal(
      (await (await request(db, "profile", null, returned)).json()).name,
      "Person",
    );
    const newCreds = {
      ...creds,
      password: crypto.randomUUID(),
      code: recoveryCode,
    };
    const reset = await request(db, "auth/recover", newCreds);
    assert.equal(reset.status, 200);
    assert.equal((await request(db, "auth/login", creds)).status, 401);
    assert.equal((await request(db, "profile", null, returned)).status, 401);
    assert.equal((await request(db, "auth/recover", newCreds)).status, 400);
    assert.equal((await request(db, "auth/login", newCreds)).status, 200);
  } finally {
    db.close();
  }
});
test("old profile is retained only with matching trusted migration identity; accounts remain isolated", async () => {
  const db = database(":memory:");
  try {
    db.prepare("INSERT INTO profiles(owner,name) VALUES(?,?)")
      .bind("former-owner", "Original finder")
      .run();
    const trust = {
      legacyId: "former-owner",
      legacyEmail: "matching@example.test",
    };
    const signup = (email) =>
      request(
        db,
        "auth/register",
        { email, username: email.split("@")[0], password: crypto.randomUUID() },
        "",
        trust,
      );
    const a = cookie(await signup("other@example.test"));
    assert.notEqual(
      (await (await request(db, "profile", null, a)).json()).name,
      "Original finder",
    );
    const b = cookie(await signup("matching@example.test"));
    assert.equal(
      (await (await request(db, "profile", null, b)).json()).name,
      "Original finder",
    );
    assert.equal((await request(db, "profile", null, "", trust)).status, 401);
  } finally {
    db.close();
  }
});
test("existing member claims a handle once", async () => {
  const db = database(":memory:");
  try {
    const b = {
      email: "legacy@example.test",
      username: "prior_user",
      password: crypto.randomUUID(),
    };
    const session = cookie(await request(db, "auth/register", b));
    db.prepare("UPDATE accounts SET username=NULL WHERE email=?")
      .bind(b.email)
      .run();
    assert.equal((await request(db, "cases", null, session)).status, 428);
    assert.equal(
      (await request(db, "auth/username", { username: "new_handle" }, session))
        .status,
      200,
    );
    assert.equal((await request(db, "cases", null, session)).status, 200);
  } finally {
    db.close();
  }
});
