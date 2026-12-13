const hubs = new WeakMap<Document, any>();

export function onDomChange(doc, win, fn) {
  let hub = hubs.get(doc);
  if (!hub) {
    const fns = new Set<() => void>();
    hub = { fns, frame: 0, observer: null };
    hub.observer = new win.MutationObserver(() => {
      if (hub.frame) return;
      hub.frame = win.requestAnimationFrame(() => {
        hub.frame = 0;
        for (const f of [...fns]) f();
      });
    });
    hub.observer.observe(doc.body, { childList: true, subtree: true });
    hubs.set(doc, hub);
  }
  hub.fns.add(fn);
}
