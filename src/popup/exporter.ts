const b64 = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
async function encryptText(text, password) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 600000;
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text)));
  return { app: "swatcher", format: 1, encrypted: true, kdf: "PBKDF2-SHA256", iterations, cipher: "AES-256-GCM", salt: b64(salt), iv: b64(iv), data: b64(data) };
}
export async function exportAll(password, id = null, copy = false) {
  if (!id) await refreshSites();
  let data: any = await chrome.storage.local.get(null);
  let name = "export";
  if (id) {
    const st = data["cas:state"];
    if (!st?.accounts?.[id]) throw new Error("No such account");
    name = `account-${String(st.accounts[id].label ?? "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || id.slice(0, 8)}`;
    data = { "cas:state": { ...st, accounts: { [id]: st.accounts[id] }, order: [id], activeId: null, resourceMap: {} }, "cas:usage": data["cas:usage"]?.[id] ? { [id]: data["cas:usage"][id] } : {} };
  }
  const payload = { app: "swatcher", format: 1, exportedAt: new Date().toISOString(), data };
  const out = password ? await encryptText(JSON.stringify(payload), password) : payload;
  const text = JSON.stringify(out, null, 2);
  if (copy) return navigator.clipboard.writeText(text);
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `swatcher-${name}-${new Date().toISOString().slice(0, 10)}${password ? "-encrypted" : ""}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e4);
}

import { mergeSites, refreshSites } from "./sites";

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function decryptText(file, password) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(file.salt), iterations: file.iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(file.iv) }, key, unb64(file.data));
  return new TextDecoder().decode(data);
}
export async function importAll(file, password) {
  const payload = file.encrypted ? JSON.parse(await decryptText(file, password)) : file;
  const data = ["swatcher", "cswap"].includes(payload.app) ? payload.data : null;
  const skipped = await mergeSites(data?.["sw:sites"]);
  if (skipped.length) sessionStorage.setItem("sw:skipped", String(skipped.length));
  const incoming = data?.["cas:state"] ?? (data?.["sw:sites"] && { version: 1, accounts: {}, order: [] });
  if (!incoming?.accounts) throw new Error("Not an export file");
  const stored: any = await chrome.storage.local.get(["cas:state", "cas:usage"]);
  const state = stored["cas:state"] ?? { ...incoming, accounts: {}, order: [], activeId: null, resourceMap: {} };
  for (const id of incoming.order) {
    const next = incoming.accounts[id], mine = state.accounts[id];
    if (!next) continue;
    if (!mine) state.order.push(id);
    // the active account's live cookies are in the browser, so its stored copy wins
    else if (id === state.activeId || !(next.savedAt > mine.savedAt)) continue;
    state.accounts[id] = next;
  }
  state.prefs = incoming.prefs ?? state.prefs;
  const usage = { ...stored["cas:usage"] };
  for (const [id, snap] of Object.entries<any>(payload.data["cas:usage"] ?? {})) {
    if (state.accounts[id] && !(usage[id]?.fetchedAt >= snap.fetchedAt)) usage[id] = snap;
  }
  const settings = ["cswap:notes", "cas:mcp", "cas:mcpName", "cas:prompt"];
  const local = await chrome.storage.local.get(settings);
  const missing = settings.filter((k) => !(k === "cswap:notes" ? (local[k] as any)?.text : local[k]) && payload.data[k]);
  await chrome.storage.local.set({ "cas:state": state, "cas:usage": usage, ...Object.fromEntries(missing.map((k) => [k, payload.data[k]])) });
}
