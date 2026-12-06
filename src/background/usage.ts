import { createSerialQueue } from './serial';
import { orderedAccounts } from './accounts';

var USAGE_KEY = "cas:usage";
export var USAGE_ALARM = "cas:usage-refresh";
export var USAGE_PERIOD_MIN = 15;
export var USAGE_MAX_AGE_MS = 6e4;
var FREE_KIND = "free_messages";
var KNOWN_MODELS = ["fable", "opus", "sonnet", "haiku"];
var RANK = { session: 0, weekly_all: 1 };
var pct = (v) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
var str2 = (v) => typeof v === "string" && v.length > 0 ? v : null;
var obj = (v) => v !== null && typeof v === "object" ? v : null;
var sortLimits = (l) => [...l].sort((a, b) => (RANK[a.kind] ?? 2) - (RANK[b.kind] ?? 2));
function parseUsage(json) {
  const o = obj(json);
  if (!o) return [];
  if (Array.isArray(o.limits)) {
    const out2 = [];
    for (const raw of o.limits) {
      const r = obj(raw);
      const percent = pct(r?.percent);
      if (!r || percent === null) continue;
      const kind = str2(r.kind) ?? "unknown";
      const model = str2(obj(obj(r.scope)?.model)?.display_name);
      const label = kind === "session" ? "5h" : kind === "weekly_all" ? "week" : model;
      if (!label) continue;
      out2.push({ kind, label, percent, resetsAt: str2(r.resets_at) });
    }
    if (out2.length > 0) return sortLimits(out2);
  }
  const out = [];
  const windowLimit = (key, kind, label) => {
    const w = obj(o[key]);
    const percent = pct(w?.utilization);
    if (w && percent !== null) out.push({ kind, label, percent, resetsAt: str2(w.resets_at) });
  };
  windowLimit("five_hour", "session", "5h");
  windowLimit("seven_day", "weekly_all", "week");
  for (const m of KNOWN_MODELS) windowLimit(`seven_day_${m}`, "weekly_scoped", m.charAt(0).toUpperCase() + m.slice(1));
  return sortLimits(out);
}
export var UsageService = class {
  constructor(deps) {
    this.deps = deps;
  }
  deps;
  serial = createSerialQueue();
  async all() {
    const got = await this.deps.area.get(USAGE_KEY);
    const all = got[USAGE_KEY] ?? {};
    for (const id of Object.keys(all)) {
      if (all[id].limits.every((l) => l.kind === FREE_KIND && Date.parse(l.resetsAt) <= this.deps.now())) delete all[id];
    }
    return all;
  }
  markLimitReached(resetsAt) {
    return this.serial(async () => {
      if (!(Date.parse(resetsAt) > this.deps.now())) return false;
      const s = await this.deps.store.load();
      const active = s.activeId ? s.accounts[s.activeId] : void 0;
      if (!active || active.status !== "ok") return false;
      const all = await this.all();
      all[active.id] = { limits: [{ kind: FREE_KIND, label: "Messages", percent: 100, resetsAt }], fetchedAt: this.deps.now() };
      await this.deps.area.set({ [USAGE_KEY]: all });
      return true;
    });
  }
  refreshActive(maxAgeMs = 0) {
    return this.serial(() => this.doRefresh(maxAgeMs));
  }
  forget(accountId) {
    return this.serial(async () => {
      const all = await this.all();
      if (!(accountId in all)) return;
      delete all[accountId];
      await this.deps.area.set({ [USAGE_KEY]: all });
    });
  }
  async doRefresh(maxAgeMs) {
    const s = await this.deps.store.load();
    const active = s.activeId ? s.accounts[s.activeId] : void 0;
    if (!active || active.status !== "ok" || !active.orgUuid) return false;
    const all = await this.all();
    const prev = all[active.id];
    if (prev && this.deps.now() - prev.fetchedAt < maxAgeMs) return false;
    let limits;
    try {
      limits = parseUsage(await this.deps.fetchUsage(active.orgUuid));
    } catch {
      return false;
    }
    if (limits.length === 0) return false;
    const next = {};
    for (const { id } of orderedAccounts(s)) {
      const snap = all[id];
      if (snap) next[id] = snap;
    }
    next[active.id] = { limits, fetchedAt: this.deps.now() };
    await this.deps.area.set({ [USAGE_KEY]: next });
    return true;
  }
};
