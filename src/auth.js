import { api } from "./api.js";
const encoder = new TextEncoder();
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async (text) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
const reply = (data, status = 200, headers = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const validName = (name) =>
  typeof name === "string" && /^[A-Za-z0-9_]{3,24}$/.test(name);
const lifetime = 604800;
function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifier(secret, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: encoder.encode(salt),
        iterations: 100000,
        hash: "SHA-512",
      },
      key,
      256,
    ),
  );
}
function cookie(req, value, age) {
  const secure = new URL(req.url).protocol === "https:";
  return (
    (secure ? "__Host-ll_session" : "ll_local_session") +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    age +
    (secure ? "; Secure" : "")
  );
}
function token(req) {
  const name = cookie(req, "", 0).split("=")[0];
  return (req.headers.get("Cookie") || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + "="))
    ?.slice(name.length + 1);
}
async function limit(db, scope, maximum, now) {
  const key = await digest(scope);
  const row = await db
    .prepare(
      "INSERT INTO auth_limits(scope,count,expires) VALUES(?,1,?) ON CONFLICT(scope) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count",
    )
    .bind(key, now + 900, now, now)
    .first();
  return row.count <= maximum;
}
async function startSession(req, db, account, extra, now) {
  const raw = random(32);
  await db
    .prepare(
      "INSERT INTO sessions(digest,owner,generation,expires) VALUES(?,?,?,?)",
    )
    .bind(await digest(raw), account.owner, account.generation, now + lifetime)
    .run();
  return reply(
    { email: account.email, username: account.username || null, ...extra },
    200,
    {
      "Set-Cookie": cookie(req, raw, lifetime),
    },
  );
}
export async function handle(req, env, trusted = {}) {
  const db = env.DB,
    path = new URL(req.url).pathname,
    now = Math.floor(Date.now() / 1000);
  const rawToken = token(req),
    sessionKey =
      rawToken && /^[a-f0-9]{64}$/.test(rawToken)
        ? await digest(rawToken)
        : null;
  if (
    req.method === "POST" &&
    req.headers.get("Origin") &&
    req.headers.get("Origin") !== new URL(req.url).origin
  )
    return reply({ error: "Invalid origin." }, 403);
  if (
    !path.startsWith("/api/auth/") ||
    path === "/api/auth/me" ||
    path === "/api/auth/username"
  ) {
    const session = sessionKey
      ? await db
          .prepare(
            "SELECT a.owner,a.email,a.username FROM sessions s JOIN accounts a ON a.owner=s.owner AND a.generation=s.generation WHERE s.digest=? AND s.expires>?",
          )
          .bind(sessionKey, now)
          .first()
      : null;
    if (path === "/api/auth/me")
      return reply({
        email: session?.email || null,
        username: session?.username || null,
      });
    if (path === "/api/auth/username") {
      if (!session) return reply({ error: "Sign in first." }, 401);
      if (
        req.method !== "POST" ||
        !req.headers.get("Content-Type")?.startsWith("application/json")
      )
        return reply({ error: "Expected JSON." }, 400);
      let username;
      try {
        username = (await req.json()).username;
      } catch {}
      if (!validName(username))
        return reply(
          { error: "Use 3–24 letters, numbers or underscores." },
          400,
        );
      const row = await db
        .prepare(
          "UPDATE OR IGNORE accounts SET username=? WHERE owner=? AND username IS NULL RETURNING username",
        )
        .bind(username, session.owner)
        .first();
      return row
        ? reply(row)
        : reply({ error: "That username is unavailable or already set." }, 409);
    }
    if (session && !session.username)
      return reply({ error: "Choose a username to continue." }, 428);
    return api(req, env, session?.owner);
  }
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!req.headers.get("Content-Type")?.startsWith("application/json"))
    return reply({ error: "Expected JSON." }, 415);
  if (path === "/api/auth/logout") {
    if (sessionKey)
      await db
        .prepare("DELETE FROM sessions WHERE digest=?")
        .bind(sessionKey)
        .run();
    return reply({ signedOut: true }, 200, {
      "Set-Cookie": cookie(req, "", 0),
    });
  }
  if (
    !["/api/auth/register", "/api/auth/login", "/api/auth/recover"].includes(
      path,
    )
  )
    return reply({ error: "Unknown endpoint." }, 404);
  if (Number(req.headers.get("content-length")) > 4096)
    return reply({ error: "Request too large." }, 413);
  let b;
  try {
    const raw = await req.text();
    if (raw.length > 4096) throw Error();
    b = JSON.parse(raw);
  } catch {
    return reply({ error: "Invalid request." }, 400);
  }
  const email =
      typeof b?.email === "string" ? b.email.trim().toLowerCase() : "",
    pass = b?.password;
  if (
    !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ||
    email.length > 254 ||
    typeof pass !== "string" ||
    !pass ||
    pass.length > 128
  )
    return reply({ error: "Enter a valid email and password." }, 400);
  if (path !== "/api/auth/login" && pass.length < 12)
    return reply(
      { error: "Choose a LostLink password with at least 12 characters." },
      400,
    );
  if (
    !(await limit(db, "network:" + String(trusted.ip || "local"), 100, now)) ||
    !(await limit(db, "email:" + email, 20, now))
  )
    return reply({ error: "Too many attempts. Try again in 15 minutes." }, 429);
  if (Math.random() < 0.02) {
    await db.prepare("DELETE FROM sessions WHERE expires<=?").bind(now).run();
    await db
      .prepare("DELETE FROM auth_limits WHERE expires<=?")
      .bind(now)
      .run();
  }
  const existing = await db
    .prepare("SELECT * FROM accounts WHERE email=?")
    .bind(email)
    .first();
  if (path === "/api/auth/login") {
    // Perform a derivation for unknown addresses as well.
    const candidate = await verifier(
      pass,
      existing?.salt || "00000000000000000000000000000000",
    );
    if (!existing || !equal(candidate, existing.verifier))
      return reply({ error: "Email or password is incorrect." }, 401);
    if (!existing.recovery_hash) {
      const recoveryCode = random(20);
      const changed = await db
        .prepare(
          "UPDATE accounts SET recovery_hash=? WHERE owner=? AND recovery_hash='' AND generation=? RETURNING owner",
        )
        .bind(await digest(recoveryCode), existing.owner, existing.generation)
        .first();
      if (changed)
        return startSession(req, db, existing, { recoveryCode }, now);
    }
    return startSession(req, db, existing, {}, now);
  }
  const salt = random(16),
    recoveryCode = random(20);
  if (path === "/api/auth/recover") {
    const invalid = () =>
      reply({ error: "The email or recovery key is incorrect." }, 400);
    const code = typeof b.code === "string" ? b.code.trim().toLowerCase() : "";
    if (
      !existing ||
      !/^[0-9a-f]{40}$/.test(code) ||
      !equal(await digest(code), existing.recovery_hash)
    )
      return invalid();
    const account = await db
      .prepare(
        "UPDATE accounts SET salt=?,verifier=?,recovery_hash=?,generation=generation+1 WHERE owner=? AND recovery_hash=? RETURNING owner,email,generation,username",
      )
      .bind(
        salt,
        await verifier(pass, salt),
        await digest(recoveryCode),
        existing.owner,
        existing.recovery_hash,
      )
      .first();
    if (!account) return invalid();
    return startSession(req, db, account, { recoveryCode }, now);
  }
  if (!validName(b.username))
    return reply(
      { error: "Choose a username with 3–24 letters, numbers or underscores." },
      400,
    );
  // Preserve a legacy owner's data only when the hosting gateway attests to the same address.
  const owner =
    trusted.legacyId && trusted.legacyEmail?.toLowerCase() === email
      ? trusted.legacyId
      : "ll:" + crypto.randomUUID();
  const row = await db
    .prepare(
      "INSERT INTO accounts(owner,email,salt,verifier,recovery_hash,username) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING owner,email,generation,username",
    )
    .bind(
      owner,
      email,
      salt,
      await verifier(pass, salt),
      await digest(recoveryCode),
      b.username,
    )
    .first();
  if (!row)
    return reply(
      {
        error: "That email or username is already in use.",
      },
      409,
    );
  return startSession(req, db, row, { recoveryCode }, now);
}
