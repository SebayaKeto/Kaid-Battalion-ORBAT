/// <reference path="../pb_data/types.d.ts" />

// - The Security Log (sign-ins and IP addresses) is for Unit Leaders only.
// - Other staff no longer receive people's IP address or raw Discord roles
//   with the account list. The server itself still uses both.
// - Logs and roster members can't be deleted through the API, which took their
//   points with them and left no record. Logs are retracted and troopers are
//   discharged instead. The superuser can still delete from the dashboard.
// - Discord sent everyone's email address along at sign-in. Nothing uses it, so
//   the ones already stored are removed (new ones aren't kept, see auth.pb.js).
// - Pages that take real work to make get their own, lower limit per visitor.
const PRIVATE = ["session_ip", "discord_roles"];
const LIMITS = [
  { label: "GET /api/orbat/assets", audience: "", duration: 10, maxRequests: 20 },
  { label: "GET /api/orbat/public/", audience: "", duration: 10, maxRequests: 40 },
  { label: "GET /api/orbat/points/", audience: "", duration: 10, maxRequests: 60 },
  { label: "GET /api/orbat/troopers/", audience: "", duration: 10, maxRequests: 60 },
  { label: "asset_entries:list", audience: "", duration: 10, maxRequests: 20 },
];
function setLimits(app, on) {
  const settings = app.settings();
  const labels = LIMITS.map((l) => l.label);
  const others = settings.rateLimits.rules.filter((r) => labels.indexOf(r.label) === -1);
  settings.rateLimits.rules = on ? LIMITS.concat(others) : others;
  app.save(settings);
}

migrate((app) => {
  const log = app.findCollectionByNameOrId("security_log");
  log.listRule = "@request.auth.is_full = true";
  log.viewRule = "@request.auth.is_full = true";
  app.save(log);

  const users = app.findCollectionByNameOrId("users");
  PRIVATE.forEach((n) => { const f = users.fields.getByName(n); if (f) f.hidden = true; });
  app.save(users);

  ["events", "members"].forEach((name) => {
    const c = app.findCollectionByNameOrId(name);
    c.deleteRule = null;
    app.save(c);
  });

  app.db().newQuery("UPDATE users SET email = ''").execute();
  setLimits(app, true);
}, (app) => {
  setLimits(app, false);
  const log = app.findCollectionByNameOrId("security_log");
  log.listRule = "@request.auth.is_full = true || @request.auth.can_promotions = true";
  log.viewRule = log.listRule;
  app.save(log);

  const users = app.findCollectionByNameOrId("users");
  PRIVATE.forEach((n) => { const f = users.fields.getByName(n); if (f) f.hidden = false; });
  app.save(users);

  const events = app.findCollectionByNameOrId("events");
  events.deleteRule = "(@request.auth.can_points = true || @request.auth.is_full = true) && status = 'pending'";
  app.save(events);
  const members = app.findCollectionByNameOrId("members");
  members.deleteRule = "@request.auth.is_full = true";
  app.save(members);
});
