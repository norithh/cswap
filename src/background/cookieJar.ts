import { ORG_COOKIE, PRESERVED_COOKIES, SESSION_COOKIE } from './claudeApi';
import { CLAUDE_HOST } from '../shared/env';

function toStored(c) {
  const s: any = {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: String(c.sameSite ?? "unspecified"),
    hostOnly: c.hostOnly
  };
  if (c.expirationDate !== void 0) s.expirationDate = c.expirationDate;
  return s;
}
function cookieUrl(c) {
  return `${c.secure ? "https" : "http"}://${c.domain.replace(/^\./, "")}${c.path || "/"}`;
}
function isExpired(c, nowMs) {
  return c.expirationDate !== void 0 && c.expirationDate * 1e3 <= nowMs;
}
export function hasLiveSession(cookies, nowMs) {
  return cookies.some((c) => c.name === SESSION_COOKIE && c.value !== "" && !isExpired(c, nowMs));
}
export function selectedOrg(cookies) {
  return cookies.find((c) => c.name === ORG_COOKIE && c.value !== "")?.value ?? null;
}
async function siteCookies(domain) {
  const all = await chrome.cookies.getAll({ domain });
  return all.filter((c) => !PRESERVED_COOKIES.has(c.name));
}
export async function snapshot(domain = CLAUDE_HOST) {
  return (await siteCookies(domain)).map(toStored);
}
export async function clear(domain = CLAUDE_HOST) {
  const doomed = await siteCookies(domain);
  await Promise.all(
    doomed.map((c) => chrome.cookies.remove({ url: cookieUrl(c), name: c.name, ...c.storeId ? { storeId: c.storeId } : {} }))
  );
  return doomed.length;
}
export async function restore(cookies, nowMs = Date.now()) {
  let restored = 0;
  for (const c of cookies) {
    if (PRESERVED_COOKIES.has(c.name) || isExpired(c, nowMs)) continue;
    const details: any = {
      url: cookieUrl(c),
      name: c.name,
      value: c.value,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite
    };
    if (!c.hostOnly) details.domain = c.domain;
    if (c.expirationDate !== void 0) details.expirationDate = c.expirationDate;
    const set = await chrome.cookies.set(details);
    if (!set) throw new Error(`Chrome refused to restore cookie ${c.name}`);
    restored++;
  }
  return restored;
}
