// one overlay thumb that follows whichever area scrolled last, hidden until then
export function installScrollbar(doc: Document) {
  const thumb = doc.createElement("div");
  thumb.className = "sbar";
  doc.body.append(thumb);
  let target: HTMLElement | null = null;
  let timer: any = 0;
  let hover = false;
  let drag: { y: number; top: number; ratio: number } | null = null;

  const geometry = () => {
    const el = target;
    if (!el?.isConnected) return null;
    const root = el === doc.documentElement;
    const view = el.clientHeight;
    const total = el.scrollHeight;
    if (total <= view + 1) return null;
    const box = root ? { top: 0, right: el.clientWidth } : el.getBoundingClientRect();
    const track = view - 8;
    const size = Math.max(32, (track * view) / total);
    const room = track - size;
    const max = total - view;
    return { box, size, room, max, top: box.top + 4 + (el.scrollTop / max) * room };
  };
  const place = () => {
    const g = geometry();
    if (!g) {
      thumb.classList.remove("on");
      return false;
    }
    thumb.style.height = `${g.size}px`;
    thumb.style.transform = `translateY(${g.top}px)`;
    thumb.style.left = `${g.box.right - 11}px`;
    return true;
  };
  const hideSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!hover && !drag) thumb.classList.remove("on");
    }, 900);
  };
  const show = () => {
    if (place()) thumb.classList.add("on");
    hideSoon();
  };

  doc.addEventListener("scroll", (e) => {
    const t = e.target as any;
    target = t === doc || t === doc.body ? doc.documentElement : t;
    show();
  }, true);
  doc.defaultView?.addEventListener("resize", () => target && place());

  thumb.addEventListener("pointerenter", () => { hover = true; clearTimeout(timer); });
  thumb.addEventListener("pointerleave", () => { hover = false; hideSoon(); });
  thumb.addEventListener("pointerdown", (e) => {
    const g = geometry();
    if (!g || !target) return;
    drag = { y: e.clientY, top: target.scrollTop, ratio: g.max / g.room };
    thumb.setPointerCapture(e.pointerId);
    thumb.classList.add("drag");
    e.preventDefault();
  });
  thumb.addEventListener("pointermove", (e) => {
    if (drag && target) target.scrollTop = drag.top + (e.clientY - drag.y) * drag.ratio;
  });
  const end = () => {
    drag = null;
    thumb.classList.remove("drag");
    hideSoon();
  };
  thumb.addEventListener("pointerup", end);
  thumb.addEventListener("pointercancel", end);
}
