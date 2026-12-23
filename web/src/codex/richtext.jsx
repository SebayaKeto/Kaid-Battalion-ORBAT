import { createContext } from "react";
import DOMPurify from "dompurify";

// Rich text for the Codex. Text from the sheet is plain (line breaks kept);
// text written in the editor is HTML. Both show through <Rich>.

const HTML_RE = /<\/?(p|br|b|strong|i|em|u|s|h[1-6]|ul|ol|li|a|img|span|div|table|thead|tbody|tr|td|th|blockquote|hr|mark|figure)\b[^>]*>/i;
export const isHtml = (s) => typeof s === "string" && HTML_RE.test(s);

// Pictures only load from this site: one on another site would hand every
// visitor's IP address to whoever runs it.
export function isLocal(address) {
  const v = String(address || "").trim();
  if (/^(data:image\/|blob:)/i.test(v)) return true;
  try { return new URL(v, window.location.origin).origin === window.location.origin; } catch { return false; }
}
// Leaves out pictures from other sites, for text pasted into the editor.
export function dropRemoteImages(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const away = [...doc.querySelectorAll("img")].filter((i) => !isLocal(i.getAttribute("src")));
  away.forEach((i) => i.remove());
  return { html: away.length ? doc.body.innerHTML : html, dropped: away.length };
}

// The styles the editor makes. Anything else (position, for one) could put a
// fake box over the whole page.
const STYLES = ["color", "background-color", "font-size", "font-weight", "font-style", "text-align", "text-decoration", "width", "min-width"];
function cleanStyle(node) {
  const style = node.getAttribute("style");
  if (!style) return;
  const keep = /url\(|image-set|image\(|\\/i.test(style) ? [] : STYLES.map((k) => [k, node.style.getPropertyValue(k)]).filter(([, v]) => v);
  if (keep.length) node.setAttribute("style", keep.map(([k, v]) => `${k}: ${v}`).join("; "));
  else node.removeAttribute("style");
}

let hooked = false;
export function sanitize(html) {
  if (!hooked) {
    hooked = true;
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "IMG") {
        node.removeAttribute("srcset");
        if (!isLocal(node.getAttribute("src"))) { node.remove(); return; }
      }
      node.removeAttribute("background");
      cleanStyle(node);
      if (node.tagName !== "A") return;
      const href = node.getAttribute("href") || "";
      if (/^(#|\/)/.test(href)) node.removeAttribute("target");
      else { node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer"); }
    });
  }
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ["target", "data-align", "colspan", "rowspan", "colwidth"],
    FORBID_ATTR: ["class", "id", "name"],
    FORBID_TAGS: ["svg", "math", "video", "audio", "picture", "source", "style", "script", "iframe", "form", "input", "button", "textarea", "select", "object", "embed"],
  });
}

// Plain text of a value, for search, labels and the short previews in the editor.
export function plain(s) {
  if (s == null) return "";
  if (!isHtml(s)) return String(s);
  const d = document.createElement("div");
  d.innerHTML = sanitize(String(s).replace(/<\/(p|h[1-6]|li|tr|blockquote)>/gi, "$&\n").replace(/<br\s*\/?>/gi, "\n"));
  return (d.textContent || "").replace(/\n{2,}/g, "\n").trim();
}

// Shows sheet text (keeping line breaks) or editor HTML.
export function Rich({ children, value, as: Tag = "span", className = "" }) {
  const v = value !== undefined ? value : children;
  if (isHtml(v)) return <div className={`cx-rich ${className}`} dangerouslySetInnerHTML={{ __html: sanitize(v) }} />;
  return <Tag className={`cx-pre ${className}`}>{v}</Tag>;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// sheet text → editor HTML: one paragraph per line
export function toHtml(v) {
  if (!v) return "";
  if (isHtml(v)) return v;
  return String(v).split("\n").map((l) => `<p>${esc(l)}</p>`).join("");
}


// Turns a stored picture name or address into something an <img> can show.
export const ImgCtx = createContext((v) => v);
