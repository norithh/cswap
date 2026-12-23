import { ACCOUNT_COLORS } from '../shared/types';
import { createSerialQueue } from './serial';

var STORE_KEY = "cas:state";
var DEFAULT_PREFS = { theme: "system", inPageSwitcher: true };
var PUBLIC_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "yahoo.com",
  "proton.me",
  "protonmail.com"
]);
var UnsupportedStoreVersion = class extends Error {
};
function emptyState() {
  return { version: 1, accounts: {}, order: [], activeId: null, resourceMap: {}, prefs: { ...DEFAULT_PREFS } };
}
function migrate(raw) {
  if (raw === void 0 || raw === null) return emptyState();
  const r = raw;
  if (r.version !== 1) throw new UnsupportedStoreVersion(`Unsupported store version ${String(r.version)}`);
  return { ...emptyState(), ...r, prefs: sanitizePrefs({ ...DEFAULT_PREFS, ...r.prefs ?? {} }) };
}
var capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function defaultLabel(identity) {
  const n = (identity.name ?? "").trim();
  if (n && n !== identity.email) return n.slice(0, 32);
  const [local = "", domain = ""] = identity.email.toLowerCase().split("@");
  const base = !domain || PUBLIC_MAIL.has(domain) ? local : domain.split(".")[0] ?? local;
  return capitalize(base);
}
function pickLabel(identity, taken) {
  const first = defaultLabel(identity);
  if (!taken.has(first)) return first;
  const second = capitalize((identity.email.split("@")[0] ?? "").toLowerCase());
  if (second && !taken.has(second)) return second;
  let n = 2;
  while (taken.has(`${first} ${n}`)) n++;
  return `${first} ${n}`;
}
export function orderedAccounts(state) {
  return state.order.map((id) => state.accounts[id]).filter((a) => a !== void 0);
}
export function toPublic(a) {
  const { cookies: _cookies, ...rest } = a;
  return rest;
}
function sanitizePrefs(p) {
  return {
    theme: p.theme === "dark" || p.theme === "light" ? p.theme : "system",
    inPageSwitcher: Boolean(p.inPageSwitcher)
  };
}
function firstFreeColor(used) {
  for (let i = 0; i < ACCOUNT_COLORS.length; i++) if (!used.has(i)) return i;
  return used.size % ACCOUNT_COLORS.length;
}
export var AccountStore = class {
  constructor(area = chrome.storage.local) {
    this.area = area;
  }
  area;
  serial = createSerialQueue();
  async load() {
    const got = await this.area.get(STORE_KEY);
    return migrate(got[STORE_KEY]);
  }
  update(fn) {
    return this.serial(async () => {
      const s = await this.load();
      fn(s);
      await this.area.set({ [STORE_KEY]: s });
      return s;
    });
  }
  async list() {
    return orderedAccounts(await this.load());
  }
  async get(id) {
    return (await this.load()).accounts[id];
  }
  async upsert(identity, cookies, now2) {
    let out;
    await this.update((s) => {
      const prev = s.accounts[identity.accountUuid];
      const others = (Object.values(s.accounts) as any[]).filter((a) => a.id !== identity.accountUuid);
      const account = {
        id: identity.accountUuid,
        email: identity.email,
        name: identity.name,
        label: prev?.label ?? pickLabel(identity, new Set(others.map((a) => a.label))),
        color: prev?.color ?? firstFreeColor(new Set(others.map((a) => a.color))),
        note: prev?.note ?? "",
        hidden: prev?.hidden ?? false,
        notePreview: prev?.notePreview ?? true,
        plan: identity.plan,
        orgUuid: identity.orgUuid,
        cookies,
        savedAt: now2,
        status: "ok"
      };
      s.accounts[account.id] = account;
      if (!s.order.includes(account.id)) s.order.push(account.id);
      out = { account, isNew: !prev };
    });
    return out;
  }
  async setCookies(id, cookies, now2) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      a.cookies = cookies;
      a.savedAt = now2;
      a.status = "ok";
    });
  }
  async setActive(id) {
    await this.update((s) => {
      const next = id !== null && s.accounts[id] ? id : null;
      if (s.activeId && s.activeId !== next) s.previousId = s.activeId;
      s.activeId = next;
    });
  }
  async setStatus(id, status) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (a) a.status = status;
    });
  }
  async rename(id, label) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      const trimmed = label.trim().slice(0, 32);
      a.label = trimmed || defaultLabel(a);
    });
  }
  async setColor(id, color) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      const n = ACCOUNT_COLORS.length;
      a.color = (Math.trunc(color) % n + n) % n;
    });
  }
  async setNote(id, note) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (a) a.note = String(note).slice(0, 2000);
    });
  }
  async setNotePreview(id, on) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (a) a.notePreview = Boolean(on);
    });
  }
  async setHidden(id, hidden) {
    await this.update((s) => {
      const a = s.accounts[id];
      if (a) a.hidden = Boolean(hidden);
    });
  }
  async remove(id) {
    await this.update((s) => {
      delete s.accounts[id];
      s.order = s.order.filter((x) => x !== id);
      if (s.activeId === id) s.activeId = null;
      for (const [key, r] of (Object.entries(s.resourceMap) as [string, any][])) if (r.accountId === id) delete s.resourceMap[key];
    });
  }
  async updatePrefs(patch) {
    await this.update((s) => {
      s.prefs = sanitizePrefs({ ...s.prefs, ...patch });
    });
  }
};
