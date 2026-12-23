// What every request goes through before it's answered, in two steps: see gate.pb.js.

const BODY_LIMIT = 64 * 1024; // bytes someone who isn't signed in can send in one request
const LIVE_LIMIT = 10;        // live connections one visitor can hold open

// ── step 1: before PocketBase's own limits and sign-in check ───────────────
function arrive(e) {
  require(`${__hooks}/lib/orbat.js`).dropForgedAddress(e);
  headers(e);
  if (isAdminDoor(e)) onlyThisPc(e);
}

function headers(e) {
  const p = e.request.url.path;
  if (p.startsWith("/api/") || p.startsWith("/_/")) return;
  const h = e.response.header();
  // Only this site's own scripts run and only its own pictures load, so another
  // site never sees visitors' IP addresses. Fonts are the one exception.
  h.set("Content-Security-Policy", [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
  ].join("; "));
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // The page itself (index.html) must never be kept by the browser, or an
  // update to the site doesn't show until someone hard-refreshes. The built
  // scripts and styles in /assets have new names on every build, so they can be cached.
  if (!p.startsWith("/assets/")) h.set("Cache-Control", "no-cache");
}

// The PocketBase admin dashboard (/_/) and superuser logins. The superusers
// table also answers to its id and to any mix of capitals, so it's looked up
// instead of comparing the address.
function isAdminDoor(e) {
  const p = e.request.url.path;
  if (p === "/_" || p.startsWith("/_/")) return true;
  const m = p.match(/^\/api\/collections\/([^/]+)/);
  if (!m) return false;
  try { return e.app.findCachedCollectionByNameOrId(m[1]).name === "_superusers"; } catch (_) { return false; }
}

// They only work on the PC running the site. From a phone on the Wi-Fi, or
// through ngrok, they are refused, so nobody elsewhere can even try the
// superuser password.
function onlyThisPc(e) {
  const addr = String(e.request.remoteAddr || "");
  const host = addr.lastIndexOf(":") > -1 ? addr.slice(0, addr.lastIndexOf(":")).replace(/^\[|\]$/g, "") : addr;
  const loopback = host === "127.0.0.1" || host === "::1" || host.indexOf("127.") === 0;
  // ngrok and other tunnels connect from this PC but say who really sent it
  const h = e.request.header;
  const forwarded = !!(h.get("X-Forwarded-For") || h.get("Forwarded") || h.get("X-Real-IP") || h.get("Ngrok-Trace-Id"));
  if (!loopback || forwarded) throw new ForbiddenError("The admin dashboard only opens on the PC running the site.");
}

// ── step 2: once PocketBase knows who is signed in ─────────────────────────
function check(e) {
  pictures();
  if (!e.auth) return smallBody(e);
  if (e.auth.collection().name === "_superusers") return onlyThisPc(e);
  if (e.auth.collection().name === "users") sameConnection(e);
}

// Without this, a stranger could fill the server's memory with a few huge
// messages. The bot's routes check its secret before they read anything.
function smallBody(e) {
  const p = e.request.url.path;
  if (!p.startsWith("/api/") || p.startsWith("/api/orbatbot/")) return;
  const size = e.request.contentLength; // -1: not saying how much is coming
  if (size < 0 || size > BODY_LIMIT) throw new ApiError(413, "That's too much to send without signing in.");
}

// IP check on every signed-in request
function sameConnection(e) {
  const path = e.request.url.path;
  if (path.indexOf("/api/collections/users/auth-with-") === 0 ||
      path === "/api/collections/users/auth-methods" ||
      path.indexOf("/api/") !== 0) return;

  const o = require(`${__hooks}/lib/orbat.js`);
  const auth = e.auth;
  const ip = e.realIP();
  const sessionIp = auth.getString("session_ip");

  if (auth.getBool("reauth_required")) {
    throw new UnauthorizedError("Please sign in again.", { code: "reauth_required" });
  }
  if (!o.sameNetwork(sessionIp, ip, o.config().ipMode)) {
    const user = e.app.findRecordById("users", auth.id);
    user.set("reauth_required", true);
    e.app.save(user);
    o.log(e.app, { user, event: "ip_changed", ip, prevIp: sessionIp, ua: o.userAgent(e), detail: "session ended; password required" });
    throw new UnauthorizedError("Your connection changed. Please sign in with your username and password.", { code: "reauth_required" });
  }
  // staff access removed (Discord roles changed): the session ends, the public view stays
  if (!o.isStaff(auth)) {
    throw new UnauthorizedError("You no longer have a staff role, so you've been signed out. The ORBAT is still open to view.", { code: "not_staff" });
  }
}

// Squad logos and asset images that the database lost come back from their saved
// copies (squad_logos, asset_images) on the first visit after each start. Not in
// onBootstrap: a brand new database has no tables yet at that point, so the
// pictures would only come back the second time the site is started.
function pictures() {
  const store = $app.store();
  if (store.get("orbatPicturesChecked")) return;
  store.set("orbatPicturesChecked", true);
  require(`${__hooks}/lib/logos.js`).restore($app);
  require(`${__hooks}/lib/assets.js`).restoreImages($app);
}

// A live connection stays open for minutes and keeps two script engines busy.
// The site only needs one, for a moment, during Discord sign-in.
function isLive(e) { return e.request.url.path === "/api/realtime" && e.request.method === "GET"; }
function live(e) {
  const store = $app.store();
  const key = "orbatLive:" + require(`${__hooks}/lib/orbat.js`).network(e.realIP());
  let open = 0;
  store.setFunc(key, (n) => { open = (Number(n) || 0) + 1; return open; });
  try {
    if (open > LIVE_LIMIT) throw new TooManyRequestsError("Too many open connections. Close some tabs and try again.");
    return e.next();
  } finally {
    store.setFunc(key, (n) => Math.max(0, (Number(n) || 0) - 1));
    if (!store.get(key)) store.remove(key);
  }
}

module.exports = { arrive, check, isLive, live };
