import { CLAUDE_TAB_PATTERN } from '../shared/env';
import { AuthError } from './claudeApi';
import { hasLiveSession, selectedOrg } from './cookieJar';

export async function reloadClaudeTabs(exceptTabId) {
  const tabs = await chrome.tabs.query({ url: CLAUDE_TAB_PATTERN });
  const ids = tabs.map((t) => t.id).filter((id) => id !== void 0 && id !== exceptTabId);
  const results = await Promise.allSettled(ids.map((id) => chrome.tabs.update(id, { url: "https://claude.ai/new" })));
  return results.filter((r) => r.status === "fulfilled").length;
}
export async function saveCurrentSession(deps) {
  const cookies = await deps.jar.snapshot();
  if (!hasLiveSession(cookies, deps.now())) return { savedTo: null, cookies, isNew: false };
  let identity;
  try {
    identity = await deps.api.whoAmI(selectedOrg(cookies));
  } catch (e) {
    if (e instanceof AuthError && e.status === 401) return { savedTo: null, cookies, isNew: false };
    throw e;
  }
  const fresh = await deps.jar.snapshot();
  const { account, isNew } = await deps.store.upsert(identity, fresh, deps.now());
  return { savedTo: account.id, cookies: fresh, isNew };
}
export var message = (e) => e instanceof Error ? e.message : String(e);
export var Switcher = class {
  constructor(deps, onChange: (...args: any[]) => void = () => {
  }) {
    this.deps = deps;
    this.onChange = onChange;
  }
  deps;
  onChange;
  running = null;
  pending = null;
  target = null;
  get switchingTo() {
    return this.target;
  }
  switchTo(accountId, force = false) {
    return new Promise((resolve) => {
      if (this.pending) this.pending.resolve({ status: "superseded", accountId: this.pending.accountId });
      this.pending = { accountId, force, resolve };
      if (!this.running) this.running = this.drain();
    });
  }
  async idle() {
    while (this.running) await this.running;
  }
  notify(...args) {
    try {
      this.onChange(...args);
    } catch {
      console.warn("Switcher onChange listener failed");
    }
  }
  async drain() {
    try {
      while (this.pending) {
        const job = this.pending;
        this.pending = null;
        this.target = job.accountId;
        this.notify(job.accountId);
        let result;
        try {
          result = await this.run(job.accountId, job.force);
        } catch (e) {
          result = { status: "error", accountId: job.accountId, message: message(e) };
        }
        this.target = null;
        job.resolve(result);
        this.notify(null, result);
      }
    } finally {
      this.running = null;
    }
  }
  async run(accountId, force = false) {
    const { jar, store: store2, api, tabs, now: now2 } = this.deps;
    const target = await store2.get(accountId);
    if (!target) return { status: "error", accountId, message: "Unknown account" };
    if (!hasLiveSession(target.cookies, now2())) {
      await store2.setStatus(accountId, "signedOut");
      return { status: "signedOut", accountId };
    }
    const previous = await saveCurrentSession(this.deps);
    if (!force && previous.savedTo === accountId) {
      await store2.setActive(accountId);
      return { status: "switched", accountId, reloadedTabs: 0 };
    }
    const rollback = async () => {
      try {
        await jar.clear();
        await jar.restore(previous.cookies, now2());
        return true;
      } catch {
        console.warn("Could not restore the previous claude.ai session");
        return false;
      }
    };
    const failure = (text, restored) => ({
      status: "error",
      accountId,
      message: restored ? text : `${text} (restoring the previous session also failed)`
    });
    try {
      await jar.clear();
      await jar.restore(target.cookies, now2());
    } catch (e) {
      return failure(message(e), await rollback());
    }
    let identity;
    try {
      identity = await api.whoAmI(target.orgUuid);
    } catch (e) {
      const restored = await rollback();
      if (e instanceof AuthError) {
        await store2.setStatus(accountId, "signedOut");
        return { status: "signedOut", accountId };
      }
      return failure(message(e), restored);
    }
    if (identity.accountUuid !== accountId) {
      return failure(`The saved session belongs to ${identity.email}`, await rollback());
    }
    try {
      await store2.setCookies(accountId, await jar.snapshot(), now2());
      await store2.setActive(accountId);
    } catch (e) {
      return failure(message(e), await rollback());
    }
    await globalThis.chrome?.storage?.local.set({ "cas:askMcp": Date.now() });
    const reloadedTabs = await tabs.reloadClaudeTabs().catch(() => 0);
    return { status: "switched", accountId, reloadedTabs };
  }
};
