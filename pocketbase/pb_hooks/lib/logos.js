// Squad logo backups. Every uploaded logo is also copied, at full size, to
// pocketbase/squad_logos/<unit>--<squad>.<ext>, an ordinary folder that goes along
// when the site files are copied. After a start (lib/gate.js), any squad without a logo gets its
// copy from that folder back, so logos survive a move to a new PC or a fresh database.

function dir(app) { return app.dataDir() + "/../squad_logos"; }

function options(app) {
  const c = require(`${__hooks}/lib/copies.js`);
  const unitKey = (section) => {
    try { return c.slug(app.findRecordById("orbat_units", section.getString("unit")).getString("key"), "unit"); } catch (_) { return "unit"; }
  };
  return {
    dir: dir(app), field: "logo",
    // "acklay--alpha-squad" for a section
    base: (s) => unitKey(s) + "--" + c.fileName(s.getString("name"), "squad"),
    oldBase: (s) => unitKey(s) + "--" + c.slug(s.getString("name"), "squad"),
    siblings: (s) => app.findRecordsByFilter("orbat_sections", "unit = {:u}", "", 0, 0, { u: s.getString("unit") }),
  };
}

// called after a section is saved: keep the copy in step with the logo and the squad name
function sync(app, section, before) {
  try {
    require(`${__hooks}/lib/copies.js`).sync(app, section, before, options(app));
  } catch (err) {
    console.log("[orbat] couldn't save a copy of the squad logo:", err);
  }
}

// after a start: give squads without a logo their saved copy back, and make any missing copies
function restore(app) {
  let restored = 0;
  try {
    const c = require(`${__hooks}/lib/copies.js`);
    const o = options(app);
    const all = app.findRecordsByFilter("orbat_sections", "id != ''", "", 0, 0);
    all.filter((s) => s.getString("logo") && c.needsCopy(s, o)).forEach((s) => sync(app, s, null));
    all.filter((s) => !s.getString("logo")).forEach((s) => {
      const file = c.saved(s, o);
      if (!file) return;
      s.set("logo", $filesystem.fileFromPath(file));
      app.save(s);
      restored++;
    });
  } catch (err) {
    console.log("[orbat] couldn't restore squad logos:", err);
  }
  if (restored) console.log(`[orbat] restored ${restored} squad logo(s) from squad_logos`);
}

module.exports = { sync, restore, dir };
