import { HOST_ID, ensureHost } from './host';
import { createLimitWatch } from './limitWatch';
import { createMenuSection } from './menuSection';
import { mcpPrompt } from './mcpPrompt';
import { promptAsk } from './promptAsk';
import { copyChat } from './copyChat';
import { handoff } from './handoff';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function boot(deps) {
  const { doc, win, send } = deps;
  const delays = [250, 1e3, 3e3];
  let ui = null;
  let pendingState = null;
  deps.onMessage((msg) => {
    const push = msg;
    if (push?.type === "state") {
      if (ui) ui.apply(push.state);
      else pendingState = push.state;
    }
  });
  let fetched = null;
  for (let attempt = 0; attempt <= delays.length && !fetched && !pendingState; attempt++) {
    if (attempt > 0) await sleep(delays[attempt - 1] ?? 0);
    fetched = await send({ type: "getState" }).catch(() => null);
  }
  let state = pendingState ?? fetched;
  doc.getElementById(HOST_ID)?.remove();
  const root = ensureHost(doc);
  if (!/^\/(login|logout|magic-link|verify|oauth)/.test(location.pathname)) void mcpPrompt(root, doc).then(() => promptAsk(root, doc)).then(() => handoff(doc));
  copyChat(root, doc, send);
  const menu = createMenuSection(doc, send);
  createLimitWatch(doc, win, send);
  const apply = (next) => {
    state = next;
    menu.update(next);
  };
  ui = { apply };
  if (state) apply(state);
  pendingState = null;
  let timer;
  const observer = new win.MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!root.host.isConnected && !doc.getElementById(HOST_ID)) (doc.body ?? doc.documentElement).appendChild(root.host);
    }, 300);
  });
  observer.observe(doc.documentElement, { childList: true });
  if (doc.body) observer.observe(doc.body, { childList: true });
}
