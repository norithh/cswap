import * as jar from './cookieJar';
import { AccountStore } from './accounts';
import { fetchUsageJson, whoAmI } from './claudeApi';
import { Switcher, reloadClaudeTabs } from './switcher';
import { AddAccountFlow } from './addAccount';
import { USAGE_ALARM, USAGE_PERIOD_MIN, UsageService } from './usage';
import { broadcastPush, buildUiState, createRouter, isRequest, refreshUsage } from './router';

export var store = new AccountStore(chrome.storage.local);
export var now = () => Date.now();
export var lastSwitch = null;
export var lastError = null;
var switchDeps = {
  jar: jar,
  store,
  api: { whoAmI: (org) => whoAmI({ preferredOrgUuid: org ?? null }) },
  tabs: { reloadClaudeTabs },
  now
};
export var usage = new UsageService({
  store,
  area: chrome.storage.local,
  fetchUsage: (org) => fetchUsageJson(org),
  now
});
var pushState = () => void broadcast().catch(() => console.warn("Could not send the latest state"));
var refreshUsageAndBroadcast = () => void refreshUsage(routerDeps, 0).catch(() => console.warn("Could not refresh usage")).then(() => broadcast()).catch(() => console.warn("Could not send the latest state"));
export var switcher = new Switcher(switchDeps, (switchingTo, result) => {
  if (switchingTo !== null) lastError = null;
  if (result?.status === "switched") {
    lastSwitch = { accountId: result.accountId, reloadedTabs: result.reloadedTabs, at: now() };
    refreshUsageAndBroadcast();
    return;
  }
  if (result?.status === "signedOut") lastError = "That account is signed out \u2014 sign in again.";
  if (result?.status === "error") lastError = result.message;
  pushState();
});
export var addFlow = new AddAccountFlow(
  {
    ...switchDeps,
    session: chrome.storage.session,
    openLoginTab: async (url) => (await chrome.tabs.create({ url, active: true })).id ?? null,
    closeTab: (id) => chrome.tabs.remove(id),
    onSaved: () => {
      lastError = null;
      refreshUsageAndBroadcast();
    }
  },
  () => pushState()
);
var routerDeps = {
  store,
  switcher,
  addFlow,
  usage,
  broadcast,
  lastSwitch: () => lastSwitch,
  lastError: () => lastError
};
var handle = createRouter(routerDeps);
export async function broadcast() {
  await broadcastPush({ type: "state", state: await buildUiState(routerDeps) });
}
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!isRequest(msg)) return false;
  void handle(msg, sender).then(sendResponse).catch(() => sendResponse({ ok: false, error: "The extension could not handle that request" }));
  return true;
});
chrome.cookies.onChanged.addListener((info) => {
  void addFlow.onCookieChanged(info).catch(() => console.warn("Could not check the new claude.ai login"));
});
void chrome.alarms.get(USAGE_ALARM).then((alarm) => alarm ? void 0 : chrome.alarms.create(USAGE_ALARM, { periodInMinutes: USAGE_PERIOD_MIN })).catch(() => console.warn("Could not schedule the usage refresh"));
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== USAGE_ALARM) return;
  void refreshUsage(routerDeps, 0).then((fetched) => fetched ? broadcast() : void 0).catch(() => console.warn("Could not refresh usage"));
});
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("popup.html");
  const [open] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] });
  if (!open) return void await chrome.tabs.create({ url });
  await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(open.windowId, { focused: true });
});
