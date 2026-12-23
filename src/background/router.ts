import { CLAUDE_TAB_PATTERN } from '../shared/env';
import { orderedAccounts, toPublic } from './accounts';
import { USAGE_MAX_AGE_MS } from './usage';

var REQUEST_TYPES = {
  getState: true,
  switch: true,
  "addAccount:start": true,
  "addAccount:current": true,
  "addAccount:cancel": true,
  "addAccount:resolveMismatch": true,
  "addAccount:dismiss": true,
  "account:update": true,
  "account:remove": true,
  "prefs:update": true,
  "limit:reached": true
};
var PAGE_REQUESTS = new Set([
  "getState",
  "limit:reached",
  "switch",
  "addAccount:start"
]);
function fromPage(sender) {
  return sender.tab !== void 0 && !(sender.url ?? "").startsWith(chrome.runtime.getURL(""));
}
export function isRequest(msg) {
  if (typeof msg !== "object" || msg === null) return false;
  const type = msg.type;
  return typeof type === "string" && Object.hasOwn(REQUEST_TYPES, type);
}
export async function buildUiState(deps) {
  const s = await deps.store.load();
  const accounts = orderedAccounts(s).map(toPublic);
  const all = await deps.usage.all();
  const usage2 = {};
  for (const a of accounts) {
    const snap = all[a.id];
    if (snap) usage2[a.id] = snap;
  }
  return {
    accounts,
    activeId: s.activeId,
    previousId: s.previousId,
    prefs: s.prefs,
    switchingTo: deps.switcher.switchingTo,
    lastSwitch: deps.lastSwitch(),
    add: await deps.addFlow.state(),
    usage: usage2,
    error: deps.lastError()
  };
}
export async function broadcastPush(push) {
  await chrome.runtime.sendMessage(push).catch(() => void 0);
  const tabs = await chrome.tabs.query({ url: CLAUDE_TAB_PATTERN });
  await Promise.allSettled(tabs.map((t) => t.id === void 0 ? Promise.resolve() : chrome.tabs.sendMessage(t.id, push)));
}
export async function refreshUsage(deps, maxAgeMs) {
  await deps.switcher.idle();
  if (await deps.addFlow.isWaiting()) return false;
  return deps.usage.refreshActive(maxAgeMs);
}
export function createRouter(deps) {
  const ok = (data) => ({ ok: true, data });
  const fail = (error) => ({ ok: false, error });
  const mutate = async (fn) => {
    const data = await fn();
    await deps.broadcast();
    return ok(data ?? null);
  };
  const afterSwitch = async (fn) => {
    await deps.switcher.idle();
    await fn();
  };
  const cancelPendingAdd = async () => {
    if (await deps.addFlow.isWaiting()) await afterSwitch(() => deps.addFlow.cancel());
  };
  async function route(req, sender) {
    switch (req.type) {
      case "getState": {
        if (!fromPage(sender)) {
          void refreshUsage(deps, USAGE_MAX_AGE_MS).then((fetched) => fetched ? deps.broadcast() : void 0).catch(() => console.warn("Could not refresh usage"));
        }
        return ok(await buildUiState(deps));
      }
      case "switch":
        if (!req.force && req.accountId === (await deps.store.load()).activeId) return ok(null);
        await cancelPendingAdd();
        void deps.switcher.switchTo(req.accountId, req.force === true);
        return ok(null);
      case "addAccount:start":
        return mutate(() => afterSwitch(() => deps.addFlow.start(req.targetAccountId ?? null)));
      case "addAccount:current":
        return mutate(() => afterSwitch(() => deps.addFlow.useCurrent()));
      case "addAccount:cancel":
        return mutate(() => afterSwitch(() => deps.addFlow.cancel()));
      case "addAccount:resolveMismatch":
        return mutate(() => afterSwitch(() => deps.addFlow.resolveMismatch(req.addAsNew)));
      case "addAccount:dismiss":
        return mutate(() => deps.addFlow.dismiss());
      case "account:update":
        return mutate(async () => {
          if (req.patch.label !== void 0) await deps.store.rename(req.accountId, req.patch.label);
          if (req.patch.color !== void 0) await deps.store.setColor(req.accountId, req.patch.color);
          if (req.patch.note !== void 0) await deps.store.setNote(req.accountId, req.patch.note);
          if (req.patch.notePreview !== void 0) await deps.store.setNotePreview(req.accountId, req.patch.notePreview);
          if (req.patch.hidden !== void 0) await deps.store.setHidden(req.accountId, req.patch.hidden);
        });
      case "account:remove":
        await cancelPendingAdd();
        return mutate(async () => {
          const state = await buildUiState(deps);
          if (state.activeId === req.accountId) {
            for (const other of state.accounts.filter((a) => a.id !== req.accountId)) {
              if ((await deps.switcher.switchTo(other.id)).status === "switched") break;
            }
          }
          await deps.store.remove(req.accountId);
          await deps.usage.forget(req.accountId);
        });
      case "limit:reached":
        return mutate(() => deps.usage.markLimitReached(req.resetsAt));
      case "prefs:update":
        return mutate(async () => {
          await deps.store.updatePrefs(req.patch);
        });
      default:
        return fail(`Unknown request ${req.type}`);
    }
  }
  return async function handle2(req, sender) {
    if (fromPage(sender) && !PAGE_REQUESTS.has(req.type)) return fail("Not available from a claude.ai page");
    try {
      return await route(req, sender);
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  };
}
