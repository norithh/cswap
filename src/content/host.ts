import { CONTENT_CSS } from './styles';

export var HOST_ID = "swatcher-root";
var roots = new WeakMap();
export function ensureHost(doc) {
  const existing = doc.getElementById(HOST_ID);
  const known = existing ? roots.get(existing) ?? existing.shadowRoot : null;
  if (known) return known;
  const host = doc.createElement("div");
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: "closed" });
  roots.set(host, root);
  const style = doc.createElement("style");
  style.textContent = CONTENT_CSS;
  root.appendChild(style);
  (doc.body ?? doc.documentElement).appendChild(host);
  return root;
}
