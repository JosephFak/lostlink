const $ = (id) => document.getElementById(id);
const modal = $("modal"),
  body = $("dialogbody"),
  labels = {
    matches: "Possible matches",
    clarify: "Needs a detail",
    none: "No match yet",
  };
let items = [],
  cases = [],
  selected = "All items",
  activePage = "board";
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (s, year = false) =>
  new Date(s.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
const categories = [
  "Bags",
  "Electronics",
  "Drinkware",
  "Stationery",
  "Accessories",
];
const pin =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/></svg>';
async function api(path, data) {
  const response = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  let parsed;
  try {
    parsed = await response.json();
  } catch {
    throw Error("The desk is unavailable. Please try again.");
  }
  if (response.status === 401) {
    location.replace("/signin.html" + location.hash);
    throw Error("Please sign in.");
  }
  if (!response.ok) throw Error(parsed.error || "Request failed.");
  return parsed;
}
function pic(r) {
  return (
    '<div class="pic ' +
    (r.image || r.photoUrl ? "" : "blank") +
    '">' +
    (r.photoUrl
      ? '<img loading="lazy" src="' +
        esc(r.photoUrl) +
        '" alt="' +
        esc(r.title) +
        '">'
      : r.image
        ? '<img src="/images/' +
          esc(r.image) +
          '.webp" alt="' +
          esc(r.title) +
          '">'
        : '<span class="papericon">Found property</span>') +
    '<span class="pill">' +
    esc(r.category) +
    "</span></div>"
  );
}
function show(html) {
  body.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function error(e) {
  $("error").textContent = e.message;
  $("error").hidden = false;
}
async function submit(form, fn) {
  const button = form.querySelector("button[type=submit],button:not([type])");
  if (button.disabled) return;
  button.disabled = true;
  const old = button.textContent;
  button.textContent = "Working…";
  try {
    await fn();
  } catch (e) {
    const target = form.querySelector(".inlineerror");
    if (target) target.textContent = e.message;
    else error(e);
  } finally {
    button.disabled = false;
    button.textContent = old;
  }
}
function renderBoard() {
  $("filters").innerHTML = ["All items", ...categories]
    .map(
      (c) =>
        '<button class="chip" data-filter="' +
        c +
        '" aria-pressed="' +
        (selected === c) +
        '">' +
        c +
        "</button>",
    )
    .join("");
  let list = items.filter(
    (r) => selected === "All items" || r.category === selected,
  );
  list.sort((a, b) =>
    $("sort").value === "name"
      ? a.title.localeCompare(b.title)
      : $("sort").value === "oldest"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date),
  );
  $("count").textContent =
    list.length + " found report" + (list.length === 1 ? "" : "s");
  $("grid").innerHTML =
    list
      .map(
        (r) =>
          '<button class="card" data-id="' +
          esc(r.id) +
          '">' +
          pic(r) +
          '<div class="cardbody"><h3>' +
          esc(r.title) +
          '</h3><div class="meta">' +
          pin +
          esc(r.location) +
          "<time>" +
          fmt(r.date) +
          "</time></div></div></button>",
      )
      .join("") || '<div class="empty">No items in this category yet.</div>';
}
function detail(id, back) {
  const r = items.find((x) => x.id === id);
  if (!r) return;
  show(
    pic(r) +
      "<h2>" +
      esc(r.title) +
      '</h2><div class="meta">' +
      pin +
      esc(r.location) +
      " · " +
      fmt(r.date, true) +
      "</div><p>" +
      esc(r.description) +
      '</p><p class="sub">Report ' +
      esc(r.id) +
      " · " +
      (r.example
        ? "Sample record · no finder account"
        : r.shared
          ? r.mine
            ? "Your listing"
            : "Posted by " + esc(r.finder)
          : "Your private report") +
      "</p>" +
      listingActions(r) +
      (back
        ? '<button class="smallbtn" id="back">Back to search</button>'
        : ""),
  );
  bindListingActions(r);
  if (back) $("back").onclick = () => result(back);
}
function renderCases() {
  $("history").innerHTML = cases.length
    ? cases
        .map(
          (c) =>
            '<button class="historyrow" data-case="' +
            esc(c.id) +
            '"><span class="pill state">' +
            labels[c.result.state] +
            "</span><strong>" +
            esc(c.turns[0]) +
            '</strong><span class="sub">' +
            fmt(c.updated, true) +
            " · " +
            c.turns.length +
            " message" +
            (c.turns.length === 1 ? "" : "s") +
            "</span></button>",
        )
        .join("")
    : '<div class="empty"><h3>No saved searches yet</h3><p>Describe something you lost on the found board. Your search will appear here.</p><a href="#board" class="smallbtn">Go to found board</a></div>';
}
async function search(query, previous) {
  const c = await api("search", {
    query,
    ...(previous ? { caseId: previous.id, revision: previous.revision } : {}),
  });
  cases = [c, ...cases.filter((x) => x.id !== c.id)];
  renderCases();
  result(c);
}
function result(c) {
  const r = c.result;
  let html =
    '<span class="pill state">' +
    labels[r.state] +
    "</span><h2>" +
    (r.state === "matches"
      ? "A possible lead."
      : r.state === "clarify"
        ? "One more detail."
        : "No matching report yet.") +
    '</h2><p class="sub">Your description · ' +
    c.turns.map(esc).join(" / ") +
    "</p>";
  if (r.state === "matches") {
    html += r.candidates
      .map(
        (x) =>
          '<article class="result"><strong>' +
          esc(x.title) +
          '</strong><div class="meta">' +
          pin +
          esc(x.location) +
          " · " +
          fmt(x.date) +
          "</div><blockquote>" +
          esc(x.quote) +
          '</blockquote><button class="smallbtn" data-source="' +
          esc(x.id) +
          '">View source report</button>' +
          contactButton(items.find((r) => r.id === x.id)) +
          "</article>",
      )
      .join("");
  }
  if (r.state === "clarify") {
    html +=
      "<p>" +
      esc(r.question) +
      '</p><form class="formgrid" id="follow"><label>Additional detail<input required maxlength="500" minlength="2" name="answer" placeholder="For example, navy with cream handles"></label><div class="inlineerror" role="alert"></div><button class="primary" type="submit">Update search</button></form>';
  }
  if (r.state === "none")
    html +=
      '<p>Your search is saved. You can check it again as more reports come in.</p><button class="primary" id="again">Search the current board again</button>';
  show(html);
  body
    .querySelectorAll("[data-contact]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          compose(items.find((r) => r.id === b.dataset.contact))),
    );
  if ($("follow"))
    $("follow").onsubmit = (e) => {
      e.preventDefault();
      submit(e.target, () => search(e.target.answer.value, c));
    };
  if ($("again"))
    $("again").onclick = async (e) => {
      e.target.disabled = true;
      try {
        await search(c.turns.join(" ").slice(0, 500));
      } catch (err) {
        error(err);
        modal.close();
      }
    };
  body
    .querySelectorAll("[data-source]")
    .forEach((b) => (b.onclick = () => detail(b.dataset.source, c)));
}
function newReport() {
  show(
    '<h2>Report a find</h2><p class="sub">Members with access to this desk can see your listing and contact you through your inbox.</p><form class="formgrid" id="reportform"><label>Item name<input name="title" required minlength="3" maxlength="70" placeholder="Blue wool scarf"></label><div class="two"><label>Category<select name="category">' +
      categories.map((c) => "<option>" + c + "</option>").join("") +
      '</select></label><label>Date found<input type="date" name="date" required></label></div><label>Found location<input name="location" required minlength="2" maxlength="80" placeholder="Library steps"></label><label>Description<textarea name="description" required minlength="10" maxlength="450" placeholder="Include its color, material, and a distinguishing detail."></textarea></label>' +
      photoInput() +
      '<div role="alert" class="inlineerror"></div><button type="submit" class="primary">Save found report</button></form>',
  );
  const f = $("reportform");
  wirePhoto(f);
  f.date.max = new Date().toISOString().slice(0, 10);
  f.date.value = f.date.max;
  f.onsubmit = (e) => {
    e.preventDefault();
    submit(f, async () => {
      const data = Object.fromEntries(new FormData(f));
      delete data.picture;
      data.shareWithMembers = true;
      data.photo = await f.photoReady;
      const r = await api("reports", data);
      items.unshift(r);
      selected = "All items";
      $("sort").value = "newest";
      renderBoard();
      location.hash = "board";
      detail(r.id);
    });
  };
}
function page() {
  activePage = ["#searches", "#inbox"].includes(location.hash)
    ? location.hash.slice(1)
    : "board";
  $("inbox").hidden = activePage !== "inbox";
  $("inboxlink").classList.toggle("active", activePage === "inbox");
  if (activePage === "inbox") refreshInbox().catch(error);
  $("board").hidden = activePage !== "board";
  $("searches").hidden = activePage !== "searches";
  $("boardlink").classList.toggle("active", activePage === "board");
  $("caseslink").classList.toggle("active", activePage === "searches");
}
$("report").onclick = newReport;
$("close").onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) {
    const b = modal.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      modal.close();
  }
};
$("sort").onchange = renderBoard;
$("filters").onclick = (e) => {
  if (e.target.dataset.filter) {
    selected = e.target.dataset.filter;
    renderBoard();
  }
};
$("grid").onclick = (e) => {
  const b = e.target.closest("[data-id]");
  if (b) detail(b.dataset.id);
};
$("history").onclick = (e) => {
  const b = e.target.closest("[data-case]");
  if (b) result(cases.find((x) => x.id === b.dataset.case));
};
$("searchform").onsubmit = (e) => {
  e.preventDefault();
  $("error").hidden = true;
  submit(e.target, () => search($("query").value));
};
$("example").onclick = () => {
  $("query").value = "I lost a tote";
  $("searchform").requestSubmit();
};
$("tour").onclick = () =>
  show(
    '<h2>A tour of the desk</h2><ol><li><b>Find an item.</b> Choose “Try a sample search.” Two tote reports fit.</li><li><b>Narrow it down.</b> Reply “navy with cream handles.” Open the source report to inspect the evidence.</li><li><b>Try a missing item.</b> Search for “purple violin” to see a no-match.</li><li><b>Add a find.</b> Report a blue wool scarf at the library. Search for “blue wool scarf” to retrieve your own record.</li><li><b>Pick up later.</b> Open My searches after a refresh.</li></ol><button class="primary" id="starttour">Start sample search</button>',
  ) || null;
body.addEventListener("click", (e) => {
  if (e.target.id === "starttour") {
    modal.close();
    location.hash = "board";
    $("example").click();
  }
});
let profile = { name: "LostLink member" },
  activeThread = null;
const stamp = (s) =>
  new Date(s).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function contactButton(r) {
  return r?.shared && !r.mine
    ? '<button class="primary contact" data-contact="' +
        esc(r.id) +
        '">Contact finder</button>'
    : "";
}
function listingActions(r) {
  if (!r.mine) return contactButton(r);
  if (!r.shared)
    return '<button id="publishLegacy" class="primary">Share this listing with members</button>';
  return (
    '<button id="editPhoto" class="soft">' +
    (r.photoUrl ? "Replace photo" : "Add a photo") +
    "</button>"
  );
}
function bindListingActions(r) {
  const contact = body.querySelector("[data-contact]");
  if (contact) contact.onclick = () => compose(r);
  if ($("publishLegacy"))
    $("publishLegacy").onclick = () => {
      show(
        '<h2>Share this listing?</h2><p>Members will see the description and location and can message you.</p><form id="shareform"><div class="inlineerror"></div><button class="primary">Publish listing</button></form>',
      );
      $("shareform").onsubmit = (e) => {
        e.preventDefault();
        submit(e.target, async () => {
          Object.assign(r, await api("share", { listing: r.id }));
          renderBoard();
          detail(r.id);
        });
      };
    };
  if ($("editPhoto"))
    $("editPhoto").onclick = () => {
      show(
        '<h2>Listing photo</h2><form class="formgrid" id="editPhotoForm">' +
          photoInput(true) +
          '<div class="inlineerror" role="alert"></div><button class="primary">Save photo</button></form>',
      );
      const f = $("editPhotoForm");
      wirePhoto(f);
      f.onsubmit = (e) => {
        e.preventDefault();
        submit(f, async () => {
          Object.assign(
            r,
            await api("update-photo", {
              listing: r.id,
              photo: await f.photoReady,
            }),
          );
          renderBoard();
          detail(r.id);
        });
      };
    };
}
function photoInput(required = false) {
  return (
    "<label>Item photo" +
    (required ? "" : " (optional)") +
    '<input type="file" name="picture" accept="image/jpeg,image/png,image/webp" ' +
    (required ? "required" : "") +
    '></label><span class="sub">JPEG, PNG or WebP · up to 12 MB</span><img class="photo-preview" alt="Selected item photo" hidden>'
  );
}
async function optimizePhoto(file) {
  if (!file) return null;
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPEG, PNG or WebP up to 12 MB.");
  const source = URL.createObjectURL(file),
    img = new Image();
  try {
    img.src = source;
    await img.decode();
    let scale = Math.min(1, 1100 / Math.max(img.width, img.height));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.82);
      if (data.length < 525000) return data;
      scale *= 0.75;
    }
    throw Error("Choose a smaller photo.");
  } finally {
    URL.revokeObjectURL(source);
  }
}
function wirePhoto(f) {
  const input = f.elements.picture,
    preview = f.querySelector(".photo-preview"),
    msg = f.querySelector(".inlineerror");
  input.onchange = () => {
    msg.textContent = "";
    preview.hidden = true;
    const task = optimizePhoto(input.files[0]);
    f.photoReady = task;
    task
      .then((data) => {
        if (f.photoReady === task && data) {
          preview.src = data;
          preview.hidden = false;
        }
      })
      .catch((e) => {
        if (f.photoReady === task) msg.textContent = e.message;
      });
  };
}
$("account").onclick = async () => {
  try {
    show(
      '<h2>My profile</h2><div class="result"><strong>@' +
        esc(signedInHandle) +
        '</strong><span class="sub">' +
        esc(signedInEmail) +
        '</span></div><p>Your username appears on listings and in conversations.</p><button id="logout" class="smallbtn">Sign out</button>',
    );
    $("logout").onclick = async () => {
      try {
        await api("auth/logout", {});
        location.replace("/signin.html");
      } catch (e) {
        error(e);
      }
    };
  } catch (e) {
    error(e);
  }
};
function composer() {
  return '<form id="messageform" class="formgrid"><label>Message<textarea required name="message" maxlength="1500" placeholder="Where would be a good place to meet?"></textarea></label><div class="inlineerror" role="alert"></div><button type="submit" class="primary">Send message</button></form>';
}
function sendHandler(payload, after) {
  const f = $("messageform");
  let nonce = crypto.randomUUID();
  f.onsubmit = (e) => {
    e.preventDefault();
    submit(f, async () => {
      const saved = await api("message", {
        ...payload,
        body: f.message.value,
        nonce,
      });
      nonce = crypto.randomUUID();
      f.reset();
      await after(saved.thread);
    });
  };
}
function compose(r) {
  show(
    '<h2>Contact finder</h2><div class="result"><strong>' +
      esc(r.title) +
      '</strong><span class="sub">To ' +
      esc(r.finder) +
      "</span></div>" +
      composer(),
  );
  sendHandler({ listing: r.id }, async (thread) => {
    location.hash = "inbox";
    await openThread(thread, r.title, r.finder);
  });
}
async function refreshInbox() {
  const threads = await api("inbox");
  $("threads").innerHTML = threads.length
    ? threads
        .map(
          (t) =>
            '<button class="historyrow" data-thread="' +
            esc(t.thread) +
            '"><strong>' +
            esc(t.title) +
            '</strong><span class="sub">' +
            esc(t.name) +
            " · " +
            esc(stamp(t.sent)) +
            "</span><p>" +
            esc((t.mine ? "You: " : "") + t.body) +
            "</p></button>",
        )
        .join("")
    : '<div class="empty"><h3>No conversations yet</h3><p>Open another member’s listing and select Contact finder to arrange a pickup.</p><a href="#board" class="smallbtn">Browse listings</a></div>';
  $("threads")
    .querySelectorAll("[data-thread]")
    .forEach(
      (button, i) =>
        (button.onclick = () =>
          openThread(
            threads[i].thread,
            threads[i].title,
            threads[i].name,
          ).catch(error)),
    );
}
async function updateMessages(thread) {
  const messages = await api("thread/" + thread);
  if (activeThread !== thread || !$("messages")) return;
  const box = $("messages"),
    atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
  box.innerHTML = messages
    .map(
      (m) =>
        '<div class="bubble ' +
        (m.mine ? "mine" : "") +
        '"><span class="sub">' +
        (m.mine ? "You" : "Them") +
        " · " +
        esc(stamp(m.sent)) +
        "</span><p>" +
        esc(m.body) +
        "</p></div>",
    )
    .join("");
  if (atEnd) box.scrollTop = box.scrollHeight;
}
async function openThread(thread, title, name) {
  activeThread = thread;
  show(
    "<h2>" +
      esc(title) +
      '</h2><p class="sub">Conversation with ' +
      esc(name) +
      '</p><div id="messages" aria-live="polite"></div>' +
      composer(),
  );
  sendHandler({ thread }, async () => {
    await updateMessages(thread);
    await refreshInbox();
  });
  await updateMessages(thread);
}
modal.addEventListener("close", () => {
  activeThread = null;
});
$("refreshInbox").onclick = () => refreshInbox().catch(error);
setInterval(() => {
  if (document.hidden) return;
  if (modal.open && activeThread && $("messages"))
    updateMessages(activeThread).catch(error);
  else if (activePage === "inbox" && !modal.open) refreshInbox().catch(error);
}, 8000);

let signedInEmail = "",
  signedInHandle = "";
try {
  const session = await api("auth/me");
  if (!session.email || !session.username) {
    location.replace("/signin.html" + location.hash);
  } else {
    signedInEmail = session.email;
    signedInHandle = session.username;
    document.body.hidden = false;
    window.addEventListener("hashchange", page);
    page();
    [items, cases] = await Promise.all([api("reports"), api("cases")]);
    renderBoard();
    renderCases();
  }
} catch (e) {
  document.body.hidden = false;
  error(e);
}
