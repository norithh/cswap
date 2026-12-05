import { sendToBackground } from '../shared/messages';
import { mount } from './popup';

void (async () => {
  const root = document.getElementById("app");
  if (!root) return;
  let initial;
  try {
    initial = await sendToBackground({ type: "getState" });
  } catch (e) {
    root.textContent = e instanceof Error ? e.message : "Could not reach the extension";
    root.className = "error";
    return;
  }
  const app = mount(root, (req) => sendToBackground(req), initial);
  chrome.runtime.onMessage.addListener((msg) => {
    const push = msg;
    if (push?.type === "state") app.update(push.state);
    return false;
  });
  setInterval(() => {
    if (!document.hidden) app.update(app.current());
  }, 15e3);
})();
