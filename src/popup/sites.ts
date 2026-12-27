import { clear, restore, snapshot } from "../background/cookieJar";
import { ACCOUNT_COLORS } from "../shared/types";
import { findEmail } from "./email";

export const CLAUDE = "claude.ai";
const KEY = "sw:sites";

export function parseDomain(text) {
  let host = "";
  try {
    host = new URL(text.includes("://") ? text : `https://${text}`).hostname.replace(/^www\./, "");
  } catch {}
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/.test(host) || host === CLAUDE || host.endsWith(`.${CLAUDE}`)) throw new Error("Enter a website like example.com");
  return host;
}
const patterns = (domain) => [`*://*.${domain}/*`];
export const allow = (domain) => chrome.permissions.request({ origins: patterns(domain) });

export async function loadSites() {
  const got: any = await chrome.storage.local.get(KEY);
  return { selected: CLAUDE, list: [], ...got[KEY] };
}
export const saveSites = (data) => chrome.storage.local.set({ [KEY]: data });

export async function addSite(data, domain, name) {
  const overlap = data.list.find((s) => s.domain.endsWith(`.${domain}`) || domain.endsWith(`.${s.domain}`));
  if (overlap) throw new Error(`${domain} shares logins with ${overlap.domain}, which is already added`);
  if (!data.list.some((s) => s.domain === domain)) data.list.push({ domain, name: name || domain, accounts: [], activeId: null });
  data.selected = domain;
  await saveSites(data);
}
export async function removeSite(data, domain) {
  data.list = data.list.filter((s) => s.domain !== domain);
  if (data.selected === domain) data.selected = CLAUDE;
  await saveSites(data);
  await chrome.permissions.remove({ origins: patterns(domain) }).catch(() => false);
}

const unexpired = (c) => !(c.expirationDate * 1e3 <= Date.now());
const auth = (cookies) => (cookies.some((c) => c.httpOnly) ? cookies.filter((c) => c.httpOnly) : cookies);
const has = (cookies, c) => cookies.find((d) => d.name === c.name && d.domain === c.domain);

function keep(site, cookies) {
  const active = site.accounts.find((a) => a.id === site.activeId);
  if (!active) return;
  const live = auth(active.cookies).filter(unexpired);
  const [was, is] = [findEmail(active.cookies), findEmail(cookies)];
  if (live.length && live.every((c) => has(cookies, c)) && !(was && is && was !== is)) active.cookies = cookies;
}
function setActive(site, id) {
  if (site.activeId && site.activeId !== id) site.previousId = site.activeId;
  site.activeId = id;
}
async function reload(domain) {
  const tabs = await chrome.tabs.query({ url: patterns(domain) });
  await Promise.allSettled(tabs.map((t) => chrome.tabs.reload(t.id)));
}
export async function saveLogin(data, site, label) {
  const cookies = await snapshot(site.domain);
  if (!cookies.length) throw new Error(`Sign in on ${site.domain} first`);
  const same = site.accounts.find((a) => a.cookies.length === cookies.length && a.cookies.every((c) => has(cookies, c)?.value === c.value));
  if (same) {
    same.label = label || same.label;
    setActive(site, same.id);
    await saveSites(data);
    return same.id;
  }
  const id = crypto.randomUUID();
  const used = new Set(site.accounts.map((a) => a.color));
  const color = ACCOUNT_COLORS.findIndex((_, i) => !used.has(i));
  const taken = new Set(site.accounts.map((a) => a.label));
  let n = 1;
  while (taken.has(`Account ${n}`)) n++;
  site.accounts.push({ id, label: label || findEmail(cookies)?.split("@")[0] || `Account ${n}`, color: Math.max(color, 0), cookies });
  setActive(site, id);
  await saveSites(data);
  return id;
}
export async function newLogin(data, site) {
  const now = await snapshot(site.domain);
  if (now.length && !site.activeId && !confirm("Any unsaved login here will be lost. Continue?")) return;
  keep(site, now);
  setActive(site, null);
  await saveSites(data);
  await clear(site.domain);
  await chrome.tabs.create({ url: `https://${site.domain}/` });
}
export async function switchLogin(data, site, id) {
  const target = site.accounts.find((a) => a.id === id);
  if (!auth(target.cookies).some(unexpired)) throw new Error(`${target.label} has expired. Delete it, sign in again and save it`);
  const now = await snapshot(site.domain);
  if (now.length && !site.activeId && !confirm("The current login is not saved and will be lost. Switch anyway?")) return;
  keep(site, now);
  try {
    await clear(site.domain);
    await restore(target.cookies);
  } catch (e) {
    await clear(site.domain);
    await restore(now);
    throw e;
  }
  setActive(site, id);
  await saveSites(data);
  await reload(site.domain);
}
export async function refreshSites() {
  const data = await loadSites();
  for (const site of data.list) keep(site, await snapshot(site.domain));
  await saveSites(data);
}
export async function mergeSites(incoming) {
  const skipped = [];
  if (!Array.isArray(incoming?.list)) return skipped;
  const data = await loadSites();
  for (const next of incoming.list) {
    try {
      const domain = parseDomain(next.domain);
      let mine = data.list.find((s) => s.domain === domain);
      if (!mine) {
        const overlap = data.list.find((s) => s.domain.endsWith(`.${domain}`) || domain.endsWith(`.${s.domain}`));
        if (overlap) throw new Error(overlap.domain);
        data.list.push((mine = { domain, name: String(next.name || domain), accounts: [], activeId: null }));
      }
      const fresh = (Array.isArray(next.accounts) ? next.accounts : []).filter((a) => a?.id && Array.isArray(a.cookies) && !mine.accounts.some((b) => b.id === a.id));
      mine.accounts.push(...fresh);
    } catch {
      skipped.push(String(next?.domain ?? "?"));
    }
  }
  await saveSites(data);
  return skipped;
}
