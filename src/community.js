const response = (v, status = 200) =>
  Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
const DEFAULT_NAME = "LostLink member";
const displayName = async (db, owner) =>
  (
    await db
      .prepare("SELECT name FROM profiles WHERE owner=?")
      .bind(owner)
      .first()
  )?.name || DEFAULT_NAME;
function photoBytes(photo) {
  if (!photo) return null;
  if (
    typeof photo !== "string" ||
    photo.length > 530000 ||
    !photo.startsWith("data:image/jpeg;base64,")
  )
    throw Error("Please choose a smaller photo.");
  const b = Uint8Array.from(atob(photo.slice(23)), (c) => c.charCodeAt(0));
  if (
    b.length < 12 ||
    b[0] !== 255 ||
    b[1] !== 216 ||
    b[2] !== 255 ||
    b.at(-2) !== 255 ||
    b.at(-1) !== 217
  )
    throw Error("Please choose a valid photo.");
  return b.buffer;
}
export async function visibleReports(repo) {
  const shared = await repo.db
    .prepare(
      "SELECT l.payload,l.owner=? AS mine,l.photo IS NOT NULL AS has_photo,l.photo_version,COALESCE('@'||a.username,p.name) AS name FROM listings l LEFT JOIN profiles p ON p.owner=l.owner LEFT JOIN accounts a ON a.owner=l.owner",
    )
    .bind(repo.owner)
    .all();
  const published = shared.results.map((r) => ({
    ...JSON.parse(r.payload),
    mine: !!r.mine,
    shared: true,
    finder: r.name || DEFAULT_NAME,
    photoUrl: r.has_photo
      ? "/api/photo/" + JSON.parse(r.payload).id + "?v=" + r.photo_version
      : null,
  }));
  const ids = new Set(published.map((r) => r.id));
  return [
    ...published,
    ...(await repo.list("report"))
      .filter((r) => !ids.has(r.id))
      .map((r) => ({ ...r, mine: true, shared: false })),
  ];
}
export async function publish(repo, row, photo) {
  let bytes;
  try {
    bytes = photoBytes(photo);
  } catch {
    return response(
      { error: "The photo could not be read. Try a JPEG, PNG or WebP image." },
      400,
    );
  }
  await repo.db
    .prepare(
      "INSERT INTO listings(id,owner,payload,photo) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .bind(row.id, repo.owner, JSON.stringify(row), bytes)
    .run();
  return response(
    {
      ...row,
      mine: true,
      shared: true,
      finder:
        (
          await repo.db
            .prepare(
              "SELECT '@'||username AS handle FROM accounts WHERE owner=?",
            )
            .bind(repo.owner)
            .first()
        )?.handle || (await displayName(repo.db, repo.owner)),
      photoUrl: bytes ? "/api/photo/" + row.id + "?v=1" : null,
    },
    201,
  );
}
export async function communityGet(path, repo) {
  const { db, owner } = repo;
  if (path === "/api/profile")
    return response({ name: await displayName(db, owner) });
  if (path.startsWith("/api/photo/")) {
    const row = await db
      .prepare("SELECT photo FROM listings WHERE id=? AND photo IS NOT NULL")
      .bind(path.slice(11))
      .first();
    return row
      ? new Response(new Uint8Array(row.photo), {
          headers: {
            "Content-Type": "image/jpeg",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private,max-age=3600",
          },
        })
      : response({ error: "Photo unavailable." }, 404);
  }
  if (path === "/api/inbox") {
    const out = await db
      .prepare(
        `WITH latest AS (SELECT thread,MAX(seq) AS seq FROM messages WHERE finder=? OR seeker=? GROUP BY thread) SELECT m.thread,m.body,m.sent,m.sender=? AS mine,json_extract(l.payload,'$.title') AS title,COALESCE('@'||a.username,p.name) AS name FROM latest JOIN messages m ON m.seq=latest.seq JOIN listings l ON l.id=m.listing LEFT JOIN profiles p ON p.owner=CASE WHEN m.finder=? THEN m.seeker ELSE m.finder END LEFT JOIN accounts a ON a.owner=CASE WHEN m.finder=? THEN m.seeker ELSE m.finder END ORDER BY m.seq DESC`,
      )
      .bind(owner, owner, owner, owner, owner)
      .all();
    return response(
      out.results.map((r) => ({ ...r, name: r.name || DEFAULT_NAME })),
    );
  }
  if (path.startsWith("/api/thread/")) {
    const thread = path.slice(12);
    const out = await db
      .prepare(
        `SELECT m.body,m.sent,m.sender=? AS mine FROM messages m WHERE thread=? AND (finder=? OR seeker=?) ORDER BY seq`,
      )
      .bind(owner, thread, owner, owner)
      .all();
    if (!out.results.length)
      return response({ error: "Conversation not found." }, 404);
    return response(out.results);
  }
  return null;
}
export async function communityPost(path, b, repo) {
  const { db, owner } = repo;
  if (path === "/api/profile") {
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (name.length < 2 || name.length > 40)
      return response(
        { error: "Use a display name between 2 and 40 characters." },
        400,
      );
    await db
      .prepare(
        "INSERT INTO profiles(owner,name) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name",
      )
      .bind(owner, name)
      .run();
    return response({ name });
  }
  if (path === "/api/share") {
    const row = await repo.get("report", String(b.listing));
    if (!row) return response({ error: "Private listing not found." }, 404);
    return publish(repo, row, null);
  }
  if (path === "/api/update-photo") {
    let bytes;
    try {
      bytes = photoBytes(b.photo);
    } catch {}
    if (!bytes) return response({ error: "Choose a valid photo." }, 400);
    const saved = await db
      .prepare(
        "UPDATE listings SET photo=?,photo_version=photo_version+1 WHERE id=? AND owner=?",
      )
      .bind(bytes, String(b.listing), owner)
      .run();
    if (!saved.meta.changes)
      return response({ error: "Listing not found." }, 404);
    const row = await db
      .prepare("SELECT photo_version FROM listings WHERE id=?")
      .bind(String(b.listing))
      .first();
    return response({
      photoUrl: "/api/photo/" + b.listing + "?v=" + row.photo_version,
    });
  }
  if (path !== "/api/message") return null;
  const body = typeof b.body === "string" ? b.body.trim() : "";
  if (
    !body ||
    body.length > 1500 ||
    typeof b.nonce !== "string" ||
    !/^[-a-f0-9]{36}$/i.test(b.nonce)
  )
    return response(
      { error: "Write a message of up to 1,500 characters." },
      400,
    );
  let thread, seeker, finder, listing;
  if (b.thread) {
    const prior = await db
      .prepare(
        "SELECT thread,seeker,finder,listing FROM messages WHERE thread=? AND (finder=? OR seeker=?) LIMIT 1",
      )
      .bind(String(b.thread), owner, owner)
      .first();
    if (!prior) return response({ error: "Conversation not found." }, 404);
    ({ thread, seeker, finder, listing } = prior);
  } else {
    const row = await db
      .prepare("SELECT owner,id FROM listings WHERE id=?")
      .bind(String(b.listing))
      .first();
    if (!row || row.owner === owner)
      return response(
        { error: "Choose a listing posted by another member." },
        400,
      );
    finder = row.owner;
    seeker = owner;
    listing = row.id;
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([listing, seeker])),
    );
    thread = Array.from(new Uint8Array(digest), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
  }
  await db
    .prepare(
      "INSERT INTO messages(thread,listing,finder,seeker,sender,body,sent,nonce) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(sender,nonce) DO NOTHING",
    )
    .bind(
      thread,
      listing,
      finder,
      seeker,
      owner,
      body,
      new Date().toISOString(),
      b.nonce,
    )
    .run();
  return response({ thread });
}
