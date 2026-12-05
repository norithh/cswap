var OUT = /out of free messages(?:\s*\([^)]*\))?\s*(?:until|resets?(?:\s+at)?|at)\s*(?:(?:next\s+)?(today|tomorrow|[a-z]+day)(?:\s+at)?\s*)?(\d{1,2}):(\d{2})(?:\s*([ap])\.?m)?/i;
var DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function parseResetText(text, now = new Date()) {
  const m = OUT.exec(text);
  if (!m) return null;
  const [, day, hh, mm, ap] = m;
  const hour = Number(hh);
  const minute = Number(mm);
  if (minute > 59) return null;
  const at = new Date(now);
  if (ap) {
    if (hour < 1 || hour > 12) return null;
    at.setHours(hour % 12 + (ap.toLowerCase() === "p" ? 12 : 0), minute, 0, 0);
  } else {
    if (hour > 23) return null;
    at.setHours(hour, minute, 0, 0);
  }
  const d = day?.toLowerCase();
  if (d === "tomorrow") at.setDate(at.getDate() + 1);
  else if (d && d !== "today") {
    const want = DAYS.indexOf(d);
    if (want < 0) return null;
    const delta = (want - at.getDay() + 7) % 7;
    at.setDate(at.getDate() + (delta === 0 && at <= now ? 7 : delta));
  } else if (at <= now) at.setDate(at.getDate() + 1);
  return at;
}

export function createLimitWatch(doc, win, send) {
  let timer = 0;
  let lastSent = "";
  let sending = false;
  const scan = () => {
    if (doc.hidden) return;
    const walker = doc.createTreeWalker(doc.body, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!/out of free/i.test(n.nodeValue)) continue;
      if (n.parentElement.closest('[data-testid="transcript-list"], [contenteditable]')) continue;
      let at = null;
      for (let el = n.parentElement, i = 0; el && !at && i < 3; el = el.parentElement, i++) at = parseResetText(el.textContent, new Date());
      if (!at) continue;
      const resetsAt = at.toISOString();
      if (resetsAt === lastSent || sending) return;
      sending = true;
      void Promise.resolve(send({ type: "limit:reached", resetsAt }))
        .then((recorded) => {
          if (recorded !== false) lastSent = resetsAt;
        })
        .catch(() => void 0)
        .finally(() => {
          sending = false;
        });
      return;
    }
  };
  new win.MutationObserver(() => {
    win.clearTimeout(timer);
    timer = win.setTimeout(scan, 1000);
  }).observe(doc.body, { childList: true, subtree: true });
  timer = win.setTimeout(scan, 1000);
  win.setInterval(scan, 30000);
  doc.addEventListener("visibilitychange", scan);
}
