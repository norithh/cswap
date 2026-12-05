import { createSerialQueue } from './serial';
import { SESSION_COOKIE, hostMatchesClaude, loginUrl } from './claudeApi';
import { hasLiveSession, selectedOrg } from './cookieJar';
import { saveCurrentSession } from './switcher';

var ADD_FLOW_KEY = "cas:addFlow";
var ADD_FLOW_TIMEOUT_MS = 15 * 60 * 1e3;
function toPublicAdd(s) {
  const base = { phase: s.phase, targetAccountId: null, mismatchEmail: null, message: null };
  switch (s.phase) {
    case "waitingLogin":
      return { ...base, targetAccountId: s.targetAccountId, message: s.message ?? null };
    case "mismatch":
      return { ...base, targetAccountId: s.targetAccountId, mismatchEmail: s.identity.email };
    case "error":
      return { ...base, message: s.message };
    default:
      return base;
  }
}
export var AddAccountFlow = class {
  constructor(deps, onChange: (...args: any[]) => void = () => {
  }) {
    this.deps = deps;
    this.onChange = onChange;
  }
  deps;
  onChange;
  serial = createSerialQueue();
  state() {
    return this.serial(async () => {
      let s = await this.read();
      if (s.phase === "waitingLogin") {
        await this.tryComplete(s);
        s = await this.read();
        if (s.phase === "waitingLogin" && this.deps.now() - s.startedAt > ADD_FLOW_TIMEOUT_MS && !hasLiveSession(await this.deps.jar.snapshot(), this.deps.now())) {
          await this.cancelNow(s);
          s = await this.read();
        }
      }
      return toPublicAdd(s);
    });
  }
  isWaiting() {
    return this.serial(async () => ["waitingLogin", "mismatch"].includes((await this.read()).phase));
  }
  start(targetAccountId = null) {
    return this.serial(async () => {
      const current = await this.read();
      if (current.phase === "waitingLogin" || current.phase === "mismatch") return;
      let previous;
      try {
        const cookies = await this.deps.jar.snapshot();
        const active = await this.deps.store.get((await this.deps.store.load()).activeId);
        const key = (list) => list?.find((c) => c.name === SESSION_COOKIE)?.value;
        if (active && key(cookies) && key(cookies) === key(active.cookies)) {
          await this.deps.store.setCookies(active.id, cookies, this.deps.now());
          previous = { savedTo: active.id, cookies };
        } else previous = await saveCurrentSession(this.deps);
      } catch (e) {
        await this.write({ phase: "error", message: e instanceof Error ? e.message : String(e) });
        return;
      }
      await this.write({
        phase: "waitingLogin",
        loginTabId: null,
        previousCookies: previous.cookies,
        previousActiveId: previous.savedTo,
        targetAccountId,
        startedAt: this.deps.now()
      });
      await this.deps.jar.clear();
      const loginTabId = await this.deps.openLoginTab(loginUrl());
      const s = await this.read();
      if (s.phase === "waitingLogin") await this.write({ ...s, loginTabId });
    });
  }
  useCurrent() {
    return this.serial(async () => {
      try {
        const { savedTo } = await saveCurrentSession(this.deps);
        if (savedTo === null) return await this.write({ phase: "error", message: "Not signed in to claude.ai" });
        await this.deps.store.setActive(savedTo);
        this.deps.onSaved();
      } catch (e) {
        await this.write({ phase: "error", message: e instanceof Error ? e.message : String(e) });
      }
    });
  }
  onCookieChanged(info) {
    if (info.removed || info.cookie.name !== SESSION_COOKIE || !hostMatchesClaude(info.cookie.domain)) return Promise.resolve();
    return this.serial(async () => {
      const s = await this.read();
      if (s.phase === "waitingLogin") await this.tryComplete(s);
    });
  }
  resolveMismatch(addAsNew) {
    return this.serial(async () => {
      const s = await this.read();
      if (s.phase !== "mismatch") return;
      if (addAsNew) await this.saveAndFinish(s.identity, s.cookies, s.loginTabId);
      else await this.cancelNow(s);
    });
  }
  cancel() {
    return this.serial(async () => {
      const s = await this.read();
      if (s.phase === "waitingLogin" || s.phase === "mismatch") await this.cancelNow(s);
      else if (s.phase !== "idle") await this.write({ phase: "idle" });
    });
  }
  dismiss() {
    return this.serial(async () => {
      const s = await this.read();
      if (s.phase === "error") await this.write({ phase: "idle" });
    });
  }
  async read() {
    const got = await this.deps.session.get(ADD_FLOW_KEY);
    return got[ADD_FLOW_KEY] ?? { phase: "idle" };
  }
  async write(s) {
    await this.deps.session.set({ [ADD_FLOW_KEY]: s });
    try {
      this.onChange(toPublicAdd(s));
    } catch {
      console.warn("AddAccountFlow onChange listener failed");
    }
  }
  async tryComplete(s) {
    const cookies = await this.deps.jar.snapshot();
    if (!hasLiveSession(cookies, this.deps.now())) return this.setMessage(s, void 0);
    let identity;
    try {
      identity = await this.deps.api.whoAmI(selectedOrg(cookies));
    } catch {
      return this.setMessage(s, await this.unverifiedMessage(s.previousActiveId));
    }
    const fresh = await this.deps.jar.snapshot();
    if (s.targetAccountId && identity.accountUuid !== s.targetAccountId) {
      await this.write({
        phase: "mismatch",
        identity,
        cookies: fresh,
        targetAccountId: s.targetAccountId,
        previousCookies: s.previousCookies,
        previousActiveId: s.previousActiveId,
        loginTabId: s.loginTabId
      });
      return;
    }
    await this.saveAndFinish(identity, fresh, s.loginTabId);
  }
  async setMessage(s, message2) {
    if (s.message === message2) return;
    const { message: _previous, ...rest } = s;
    await this.write(message2 === void 0 ? rest : { ...rest, message: message2 });
  }
  async unverifiedMessage(previousActiveId) {
    const previous = previousActiveId === null ? void 0 : await this.deps.store.get(previousActiveId);
    const back = previous ? `go back to ${previous.label}` : "go back to being signed out";
    return `Signed in, but claude.ai's identity check failed \u2014 reopen this popup to try again, or Cancel to ${back}.`;
  }
  async saveAndFinish(identity, cookies, loginTabId) {
    const { account } = await this.deps.store.upsert(identity, cookies, this.deps.now());
    await this.deps.store.setActive(account.id);
    await this.write({ phase: "idle" });
    this.deps.onSaved();
    await this.deps.tabs.reloadClaudeTabs(loginTabId ?? void 0);
  }
  async cancelNow(s) {
    await this.deps.jar.clear();
    await this.deps.jar.restore(s.previousCookies, this.deps.now());
    await this.deps.store.setActive(s.previousActiveId);
    if (s.loginTabId !== void 0 && s.loginTabId !== null) await this.deps.closeTab(s.loginTabId).catch(() => void 0);
    await this.write({ phase: "idle" });
    await this.deps.tabs.reloadClaudeTabs();
  }
};
