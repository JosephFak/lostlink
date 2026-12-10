const $ = (id) => document.getElementById(id),
  f = $("authForm");
const modes = {
  login: [
    "Sign in to LostLink",
    "Open your found board, saved searches, and inbox.",
    "Sign in",
  ],
  register: [
    "Create your account",
    "Choose a unique username with 3–24 letters, numbers or underscores.",
    "Create account",
  ],
  username: [
    "Choose your username",
    "This name will appear on your listings and messages. Use 3–24 letters, numbers or underscores.",
    "Save username",
  ],
  recover: [
    "Reset your password",
    "Enter your saved recovery key and choose a new LostLink password.",
    "Reset password",
  ],
};
let mode = "login";
function render(next) {
  mode = next;
  const [title, intro, submit] = modes[next];
  $("authTitle").textContent = title;
  $("intro").textContent = intro;
  $("authSubmit").textContent = submit;
  const visible = {
    email: next !== "username",
    username: ["username", "register"].includes(next),
    code: next === "recover",
    password: ["recover", "register", "login"].includes(next),
  };
  for (const [name, active] of Object.entries(visible)) {
    const el = f.elements[name];
    el.closest("label").hidden = !active;
    el.disabled = !active;
    el.required = active;
  }
  f.password.value = "";
  f.code.value = "";
  f.password.autocomplete =
    next === "login" ? "current-password" : "new-password";
  f.password.minLength = next === "login" ? 1 : 12;
  $("passLabel").textContent =
    next === "login" ? "Password" : "New LostLink password (12+ characters)";
  $("switchMode").hidden = next === "username";
  $("switchMode").textContent =
    next === "login" ? "Create an account" : "Back to sign in";
  $("forgot").hidden = next !== "login";
  $("forgot").textContent =
    next === "recover" ? "Request another code" : "Forgot password?";
  $("authError").textContent = "";
}
$("switchMode").onclick = () => render(mode === "login" ? "register" : "login");
$("forgot").onclick = () => render("recover");
const proceed = () => location.replace("/" + location.hash);
f.onsubmit = async (e) => {
  e.preventDefault();
  if ($("authSubmit").disabled) return;
  $("authSubmit").disabled = true;
  $("authError").textContent = "";
  try {
    const response = await fetch("/api/auth/" + mode, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(f))),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Please try again.");
    if (data.recoveryCode) {
      f.reset();
      f.hidden = true;
      document.querySelector(".auth-links").hidden = true;
      $("authTitle").textContent = "Save your recovery key";
      $("intro").textContent =
        "Store this key in your password manager. You’ll need it if you forget your password.";
      $("newKey").textContent = data.recoveryCode;
      $("keyPanel").hidden = false;
      $("savedKey").onclick = () => {
        if (data.username) proceed();
        else location.reload();
      };
    } else if (!data.username) render("username");
    else proceed();
  } catch (e) {
    $("authError").textContent = e.message;
  } finally {
    $("authSubmit").disabled = false;
  }
};
render("login");
try {
  const r = await fetch("/api/auth/me", { cache: "no-store" });
  if (r.ok) {
    const s = await r.json();
    if (s.email) {
      if (s.username) proceed();
      else render("username");
    }
  }
} catch {}
