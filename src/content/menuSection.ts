import { onDomChange } from "./domWatch";
var MARK = "data-swatcher";
var LOG_OUT = '[data-testid="user-menu-logout"]';
var SUBMENU_ROW = '[role="menuitem"][aria-haspopup="menu"]';
var SVG = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
var LOGO_ICON = `<svg width="20" height="20" viewBox="0 0 128 128" aria-hidden="true"><defs><mask id="swatcher-m"><rect width="128" height="128" fill="#fff"/><circle cx="45" cy="48" r="16" fill="#000" stroke="#000" stroke-width="9.25"/><path d="M18 96 A27 24.25 0 0 1 72 96 Z" fill="#000" stroke="#000" stroke-width="9.25" stroke-linejoin="round"/></mask></defs><g mask="url(#swatcher-m)" fill="none" stroke="currentColor" stroke-width="6.25"><circle cx="83.25" cy="48" r="13.75"/><path d="M59.25 94 A24 22 0 0 1 107.25 94 Z" stroke-linejoin="round"/></g><circle cx="45" cy="48" r="16" fill="currentColor"/><path d="M18 96 A27 24.25 0 0 1 72 96 Z" fill="currentColor"/></svg>`;
var CHECK_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" ${SVG}><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>`;

export function createMenuSection(doc, send) {
  const win = doc.defaultView;
  let state = null;
  let flyout = null;
  let trigger = null;
  let hideTimer = 0;
  const run = (req) => void Promise.resolve(send(req)).catch(() => console.warn("Swatcher request failed"));
  const svg = (html) => {
    const s = doc.createElement("span");
    s.style.cssText = "flex:none;display:inline-flex;align-items:center;justify-content:center";
    s.innerHTML = html;
    return s;
  };
  const item = (tpl, lead, label, title, tail, subs = []) => {
    const el = tpl.cloneNode(true);
    for (const a of ["id", "data-state", "data-highlighted", "aria-labelledby", "data-testid", "href", "aria-expanded"]) el.removeAttribute(a);
    el.setAttribute(MARK, "1");
    el.tabIndex = -1;
    const glyph = el.querySelector('[data-cds="Icon"]');
    const text = el.querySelector(".truncate");
    if (glyph && text) {
      if (lead) glyph.replaceWith(lead);
      else (glyph.parentElement !== el ? glyph.parentElement : glyph).remove();
      text.textContent = label;
      for (const [t, bad] of subs) {
        const line = doc.createElement("div");
        line.textContent = t;
        line.style.cssText = `font-size:13px;line-height:18px;overflow:hidden;text-overflow:ellipsis;${bad ? "color:#e5584b" : "opacity:.6"}`;
        text.append(line);
      }
    } else {
      el.replaceChildren(lead, doc.createElement("span"));
      el.lastChild.textContent = label;
      el.lastChild.style.cssText = "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    }
    const labelEl = text ?? el.lastChild;
    if (title) labelEl.title = title;
    if (tail) el.append(tail);
    return el;
  };
  const limitLeft = (a) => {
    const now = Date.now();
    let end = 0;
    for (const l of state.usage?.[a.id]?.limits ?? []) {
      const t = Date.parse(l.resetsAt);
      if (l.percent >= 100 && t > now) end = Math.max(end, t);
    }
    if (!end) return "";
    const m = Math.ceil((end - now) / 6e4);
    const d = Math.floor(m / 1440);
    const h = Math.floor(m % 1440 / 60);
    return d ? `${d}d ${h}h ${m % 60}m left` : h ? `${h}h ${m % 60}m left` : `${m}m left`;
  };
  const hide = () => {
    clearTimeout(hideTimer);
    flyout?.remove();
    flyout = null;
    trigger?.removeAttribute("data-highlighted");
    trigger?.setAttribute("aria-expanded", "false");
  };
  const hideSoon = () => {
    clearTimeout(hideTimer);
    hideTimer = win.setTimeout(hide, 150);
  };
  const show = (menu, row, tpl, sep) => {
    clearTimeout(hideTimer);
    if (flyout) return;
    const close = () => {
      hide();
      menu.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    };
    const cs = win.getComputedStyle(menu);
    const box = doc.createElement("div");
    box.setAttribute(MARK, "1");
    box.setAttribute("role", "menu");
    box.setAttribute("aria-label", "Accounts");
    box.style.cssText = `position:fixed;z-index:2147483646;pointer-events:auto;min-width:280px;max-width:560px;max-height:70vh;overflow:auto;scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.35) transparent;box-sizing:border-box;padding:6px;background:${cs.backgroundColor};color:${cs.color};border:${cs.border};border-radius:${cs.borderRadius};box-shadow:${cs.boxShadow};font:${cs.font}`;
    const radius = win.getComputedStyle(tpl).borderRadius;
    const bad = "color:#e5584b;";
    const pick = (el, action) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
        action();
      });
      box.append(el);
    };
    for (const a of state.accounts.filter((x) => !x.hidden)) {
      const signedOut = a.status === "signedOut";
      const active = a.id === state.activeId;
      const left = limitLeft(a);
      const el = doc.createElement("div");
      el.setAttribute(MARK, "1");
      el.setAttribute("role", "menuitem");
      el.style.cssText = `display:flex;align-items:center;gap:12px;box-sizing:border-box;min-height:${tpl.offsetHeight}px;padding:6px 12px;border-radius:${radius};cursor:pointer`;
      el.addEventListener("mouseenter", () => { el.style.background = "color-mix(in srgb, currentColor 8%, transparent)"; });
      el.addEventListener("mouseleave", () => { el.style.background = ""; });
      const col = doc.createElement("div");
      col.style.cssText = "flex:1;min-width:0;display:flex;flex-direction:column";
      const top = doc.createElement("div");
      top.style.cssText = "display:flex;align-items:baseline;gap:12px;min-width:0";
      col.append(top);
      const line = (t, css) => {
        const d = doc.createElement("div");
        d.textContent = t;
        d.style.cssText = `overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${css}`;
        top.append(d);
      };
      const mail = a.email ? doc.createElement("div") : null;
      if (mail) {
        mail.textContent = a.email;
        mail.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;opacity:.6";
      }
      line(a.label, "flex:0 1 auto;min-width:0;font-size:14px;line-height:20px;font-weight:500;");
      if (a.plan) line(a.plan, "flex:none;font-size:12px;line-height:16px;opacity:.6;");
      if (!active && a.id === state.previousId) line("Previous", "flex:none;font-size:12px;line-height:16px;color:#5b9dd9;");
      if (signedOut) line("Signed out \u00B7 click to sign in", `flex:none;font-size:12px;line-height:16px;${bad}`);
      else if (left) line(`Limit \u00B7 ${left}`, `flex:none;font-size:12px;line-height:16px;${bad}`);
      if (mail) col.append(mail);
      const tick = doc.createElement("span");
      tick.style.cssText = "flex:none;width:16px;height:16px;display:inline-flex";
      if (active) tick.innerHTML = CHECK_ICON;
      el.append(col, tick);
      pick(el, () => active ? void 0 : run(signedOut ? { type: "addAccount:start", targetAccountId: a.id } : { type: "switch", accountId: a.id }));
    }
    if (sep) box.append(sep.cloneNode(true));
    const add = item(tpl, null, "Add another account", "", null);
    add.addEventListener("mouseenter", () => add.setAttribute("data-highlighted", ""));
    add.addEventListener("mouseleave", () => add.removeAttribute("data-highlighted"));
    pick(add, () => run({ type: "addAccount:start" }));
    box.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); });
    box.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    box.addEventListener("mouseleave", hideSoon);
    doc.body.append(box);
    flyout = box;
    row.setAttribute("data-highlighted", "");
    row.setAttribute("aria-expanded", "true");
    const r = row.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const left = m.right + 4 + w <= win.innerWidth ? m.right + 4 : Math.max(4, m.left - 4 - w);
    const top = Math.max(4, Math.min(r.top - parseFloat(cs.paddingTop || "0"), m.bottom - h, win.innerHeight - h - 4));
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
  };
  const mount = (menu) => {
    menu.querySelectorAll(`[${MARK}]`).forEach((n) => n.remove());
    if (trigger && !trigger.isConnected) hide();
    if (!state?.prefs.inPageSwitcher || state.accounts.length === 0) return;
    const out = menu.querySelector(LOG_OUT);
    if (!out) return;
    const prev = out.previousElementSibling;
    const sep = prev?.getAttribute("role") === "separator" ? prev : null;
    const before = sep ?? out;
    const sub = menu.querySelector(SUBMENU_ROW);
    const row = sub ? item(sub, svg(LOGO_ICON), "Switch accounts", "", null) : item(out, svg(LOGO_ICON), "Switch accounts", "", null);
    row.setAttribute("aria-haspopup", "menu");
    row.setAttribute("aria-expanded", "false");
    const open = () => show(menu, row, out, sep);
    row.addEventListener("mouseenter", open);
    row.addEventListener("mouseleave", hideSoon);
    row.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      open();
    });
    row.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        open();
      }
    });
    trigger = row;
    before.parentNode.insertBefore(row, before);
  };
  const KEYS = /^(?:(?:ctrl|cmd|alt|shift|opt|option|meta|[\u2318\u2325\u21E7\u2303])\s*\+?\s*)+.{0,3}$/i;
  const stripKeys = (menu) => {
    for (const el of menu.querySelectorAll('[role="menuitem"] *')) {
      if (el.textContent.length < 20 && KEYS.test(el.textContent.trim())) el.style.display = "none";
    }
  };
  const scan = () => {
    if (flyout && !trigger?.isConnected) hide();
    for (const menu of doc.querySelectorAll('[role="menu"]')) {
      if (menu === flyout) continue;
      stripKeys(menu);
      if (!menu.querySelector(`[${MARK}]`)) mount(menu);
    }
  };
  onDomChange(doc, win, scan);
  return {
    update(next) {
      state = next;
      hide();
      for (const menu of doc.querySelectorAll('[role="menu"]')) {
        if (menu.querySelector(`[${MARK}]`)) mount(menu);
      }
    },
  };
}
