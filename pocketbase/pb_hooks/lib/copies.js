// Plain copies of uploaded pictures (squad_logos, asset_images): the parts
// lib/logos.js and lib/assets.js share.

const EXTS = ["png", "jpg", "jpeg", "webp", "gif"];

function slug(v, fallback) {
  return String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || fallback;
}

// File name for a record's name. "Alpha Squad" is alpha-squad. A name the slug
// can't tell apart from another ("M-16" and "M 16") gets a short code on the
// end, made from the name so it's the same on a new PC or a fresh database.
function fileName(name, fallback) {
  const lower = String(name || "").trim().toLowerCase();
  const s = slug(lower, fallback);
  return s.replace(/-/g, " ") === lower ? s : s + "-" + $security.md5(lower).slice(0, 6);
}

function ext(file) {
  const x = String(file).split(".").pop().toLowerCase();
  return EXTS.indexOf(x) === -1 ? "png" : x;
}
function exists(path) { try { $os.stat(path); return true; } catch (_) { return false; } }
function find(dir, base) { return EXTS.map((x) => `${dir}/${base}.${x}`).filter(exists)[0] || ""; }
function remove(dir, base) {
  EXTS.forEach((x) => { const p = `${dir}/${base}.${x}`; if (exists(p)) { try { $os.remove(p); } catch (_) {} } });
}

// o: { dir, field, base(record), oldBase(record), siblings(record) }
//   oldBase: the name used before the short codes; siblings: the records it could clash with
function others(r, o) { return o.siblings(r).filter((x) => x.id !== r.id); }
// removes a copy unless another record with a picture uses the same file
function drop(r, o, base) {
  if (!others(r, o).some((x) => x.getString(o.field) && o.base(x) === base)) remove(o.dir, base);
}
// an old-style copy is only certain to be this record's if no other could have made it
function ownsOld(r, o) { return !others(r, o).some((x) => o.oldBase(x) === o.oldBase(r)); }

// after a save: keep the copy in step with the picture and the name
function sync(app, r, before, o) {
  const base = o.base(r);
  const file = r.getString(o.field);
  if (before && (o.base(before) !== base || (before.getString(o.field) && !file))) {
    drop(before, o, o.base(before));
    if (ownsOld(before, o)) drop(before, o, o.oldBase(before));
  }
  if (!file) { drop(r, o, base); return; }
  const to = `${o.dir}/${base}.${ext(file)}`;
  if (before && before.getString(o.field) === file && exists(to)) return;
  const data = $os.readFile(`${app.dataDir()}/storage/${r.collection().id}/${r.id}/${file}`);
  $os.mkdirAll(o.dir, 0o755);
  remove(o.dir, base);
  $os.writeFile(to, data, 0o644);
  if (o.oldBase(r) !== base && ownsOld(r, o)) drop(r, o, o.oldBase(r));
}

// after a start: the saved copy for a record that has no picture, or ""
function saved(r, o) {
  return find(o.dir, o.base(r)) || (ownsOld(r, o) ? find(o.dir, o.oldBase(r)) : "");
}
// a record with a picture whose copy is missing, or may hold another record's picture
function needsCopy(r, o) { return !find(o.dir, o.base(r)) || (o.base(r) === o.oldBase(r) && !ownsOld(r, o)); }

module.exports = { slug, fileName, sync, saved, needsCopy };
