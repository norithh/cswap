import { onDomChange } from "./domWatch";
import { orgId } from "./org";
import { mcpPrompt, CSS as DIALOG_CSS } from "./mcpPrompt";
import { promptAsk } from "./promptAsk";
import { ACCOUNT_COLORS } from "../shared/types";
const CSS = ".cc{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:#232428;color:#ece8df;border:1px solid rgba(236,232,223,.16);font:13px system-ui,sans-serif}";

function fence(s) {
  const longest = Math.max(2, ...(s.match(/`+/g) ?? []).map((r) => r.length));
  const bar = "`".repeat(longest + 1);
  return `${bar}\n${s}\n${bar}`;
}

function asText(v) {
  if (typeof v === "string") return v;
  if (v === undefined || v === null) return "";
  if (Array.isArray(v)) return v.map((x) => (x?.type === "text" && typeof x.text === "string" ? x.text : JSON.stringify(x, null, 2))).join("\n");
  return JSON.stringify(v, null, 2);
}

const OPTS = { last: 0, n: 10, you: true, replies: true, calls: true, results: true, files: true, draft: true };
const OPT_KEY = "cas:copy";
const ALL = { you: true, replies: true, calls: true, results: true, files: true, draft: false };
const PICK_CSS = `.cp .sub{margin-top:-8px;color:var(--cds-text-secondary,#a8a8a8);font-size:13px}.cp .q{height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--cds-border-line,rgba(255,255,255,.12));background:var(--cds-fill-field,rgba(255,255,255,.05));color:inherit;font:inherit;outline:0}.cp .list{display:flex;flex-direction:column;gap:2px;max-height:min(50vh,360px);overflow:auto;margin:0 -8px;padding:0 8px}.cp .acc{display:flex;align-items:center;gap:12px;width:100%;height:auto;min-height:52px;padding:6px 8px;text-align:left}.cp .acc[hidden]{display:none}.cp .acc .av{flex:none;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:600}.cp .acc .t{min-width:0;display:flex;flex-direction:column}.cp .acc .t>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cp .acc small{color:var(--cds-text-secondary,#a8a8a8)}.cp .acc em{margin-left:auto;padding-left:8px;font-style:normal;font-size:12px;color:var(--cds-text-secondary,#a8a8a8)}`;
const MSG_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9" height="9" rx="2"/><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M11.5 9.5v4M9.5 11.5h4"/></svg>';
const NOTE = "Tool calls and tool replies aren't important, only read if required.";
const ROWS = [["you", "Your messages"], ["replies", "Replies"], ["calls", "Tool calls"], ["results", "Tool results"], ["files", "Attachments"], ["draft", "Draft message"]];
const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3 3 7-7"/></svg>';
const COPY_CSS = DIALOG_CSS.replaceAll(".mcp", ".cp") + `.cp form{gap:16px}.cp .r{display:flex;align-items:center;gap:12px}.cp .lbl{color:var(--cds-text-secondary,#a8a8a8)}.cp .seg{display:inline-flex;padding:2px;border-radius:10px;background:var(--cds-fill-field,rgba(255,255,255,.05))}.cp .seg button{height:28px;border-radius:8px;color:var(--cds-text-secondary,#a8a8a8)}.cp .seg button[aria-pressed=true]{background:var(--cds-fill-ghost-hover,rgba(255,255,255,.12));color:inherit}.cp .step{display:inline-flex;align-items:center;margin-left:auto;transition:opacity .15s}.cp .step[data-off]{opacity:.45}.cp .step button{width:28px;height:28px;padding:0;font-size:16px;line-height:1}.cp .step span{min-width:36px;text-align:center;font-variant-numeric:tabular-nums}.cp .pills{display:flex;flex-wrap:wrap;gap:8px}.cp .pill{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--cds-border-line,rgba(255,255,255,.14));color:var(--cds-text-secondary,#a8a8a8);transition:background .15s,color .15s}.cp .pill svg{width:14px;height:14px;display:none}.cp .pill[aria-pressed=true]{background:var(--cds-fill-ghost-hover,rgba(255,255,255,.1));color:var(--cds-text-primary,#ededed);border-color:transparent}.cp .pill[aria-pressed=true] svg{display:block}.cp button:focus-visible{outline:2px solid var(--cds-border-strong,rgba(255,255,255,.4));outline-offset:1px}`;

async function savedOpts() {
  const got: any = await globalThis.chrome?.storage?.local?.get(OPT_KEY).catch(() => ({}));
  return { ...OPTS, ...got?.[OPT_KEY] };
}

function fmtInput(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return asText(v);
  const e = Object.entries(v);
  return e.map(([k, x]) => (typeof x !== "string" ? `${k}: ${JSON.stringify(x)}` : e.length === 1 ? x : x.includes("\n") ? `${k}:\n${x}` : `${k}: ${x}`)).join("\n");
}

function blockText(b, o) {
  if (b.type === "text") return b.text;
  if (b.type === "tool_use") return !o.calls ? "" : `**Tool call: ${b.name ?? "unknown"}**\n${fence(fmtInput(b.input))}`;
  if (b.type === "tool_result") return !o.results ? "" : `**Tool result${b.name ? `: ${b.name}` : ""}${b.is_error ? " (error)" : ""}**\n${fence(asText(b.content))}`;
  return "";
}

function draftText() {
  const box: any = document.querySelector('div[contenteditable="true"]');
  return String(box?.innerText ?? "").trim();
}

async function load() {
  const id = location.pathname.match(/\/chat\/([0-9a-f-]{36})/)?.[1];
  if (!id) return null;
  const org = await orgId();
  const res = await fetch(`/api/organizations/${org}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`);
  if (!res.ok) throw new Error(String(res.status));
  const c = await res.json();
  const byId = new Map<string, any>(c.chat_messages.map((m) => [m.uuid, m]));
  const branch = [];
  for (let m = byId.get(c.current_leaf_message_uuid); m; m = byId.get(m.parent_message_uuid)) branch.unshift(m);
  return { name: c.name, all: branch.length ? branch : [...c.chat_messages].sort((a, b) => a.index - b.index) };
}

function render(msgs, o) {
  return msgs.map((m) => {
    const talk = m.sender === "human" ? o.you : o.replies;
    const body = m.content ? m.content.map((b) => (b.type === "text" ? (talk ? b.text : "") : blockText(b, o))).filter(Boolean).join("\n\n") : talk ? m.text || "" : "";
    const files = (o.files ? m.attachments ?? [] : []).map((a) => `[${a.file_name}]\n${a.extracted_content ?? ""}`);
    const text = [body, ...files].filter(Boolean).join("\n\n");
    return text && `## ${m.sender === "human" ? "Human" : "Assistant"}\n${text}`;
  }).filter(Boolean);
}

async function chatText(o = OPTS) {
  const d = await load();
  if (!d) return null;
  const draft = o.draft ? draftText() : "";
  const tail = draft ? `\n## Draft (unsent)\n${draft}\n` : "";
  return `${NOTE}\n\n# ${d.name}\n\n${render(o.last > 0 ? d.all.slice(-o.last) : d.all, o).join("\n\n")}\n${tail}`;
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {}
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("clipboard");
}

export function copyChat(root, doc, send) {
  let timer = 0;
  const toast = (msg) => {
    root.querySelector(".cc")?.remove();
    const el = doc.createElement("div");
    el.className = "cc";
    el.innerHTML = `<style>${CSS}</style>`;
    el.append(msg);
    root.appendChild(el);
    clearTimeout(timer);
    timer = setTimeout(() => el.remove(), 1800);
  };
  const run = async (o = OPTS) => {
    try {
      const text = await chatText(o);
      if (!text) return toast("Open a chat first");
      await writeClipboard(text);
      toast("Chat copied");
    } catch (e) {
      toast(`Copy failed${/^\d+$/.test(e?.message) ? ` (${e.message})` : ""}`);
    }
  };
  const ICON = '<span aria-hidden="true" style="display:inline-flex;font-size:calc(1.25rem * var(--cds-rem-scale, 1))"><svg width="1em" height="1em" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><mask id="swatcher-gap" maskUnits="userSpaceOnUse"><rect width="20" height="20" fill="#fff"/><g stroke="#000" stroke-width="4.5"><circle cx="7.25" cy="7" r="2.75"/><path d="M2.5 16.25a4.75 4.5 0 0 1 9.5 0"/></g></mask><g mask="url(#swatcher-gap)"><circle cx="13.5" cy="7" r="2.25"/><path d="M10 16.25a3.75 3.75 0 0 1 7.5 0"/></g><circle cx="7.25" cy="7" r="2.75"/><path d="M2.5 16.25a4.75 4.5 0 0 1 9.5 0"/></svg></span>';
  const MENU_CSS = ".cm{position:fixed;z-index:2147483647;min-width:160px;padding:4px;box-sizing:border-box;border-radius:12px;background:var(--cds-surface-2,#1f1f1f);color:var(--cds-text-primary,#ededed);border:1px solid var(--cds-border-line,rgba(255,255,255,.12));box-shadow:var(--cds-shadow-popover,0 8px 24px rgba(0,0,0,.32));font:430 14px/20px var(--cds-font-sans,system-ui),system-ui,sans-serif}.cm button{display:flex;width:100%;align-items:center;height:32px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer;text-align:left}.cm button:hover,.cm button:focus-visible{background:var(--cds-fill-ghost-hover,rgba(255,255,255,.07));outline:0}";
  let btn = null;
  let menu = null;
  const closeMenu = () => {
    if (!menu) return;
    menu.remove();
    menu = null;
    doc.removeEventListener("pointerdown", outside, true);
    doc.removeEventListener("keydown", escape, true);
    btn?.setAttribute("aria-expanded", "false");
  };
  const outside = (e) => {
    const path = e.composedPath();
    if (!path.includes(root.host) && !path.includes(btn)) closeMenu();
  };
  const escape = (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    closeMenu();
    btn?.focus();
  };
  const pick = async (o) => {
    let text;
    try {
      text = await chatText(o);
    } catch {
      return toast("Copy failed");
    }
    if (!text) return toast("Open a chat first");
    const st = await send({ type: "getState" }).catch(() => null);
    const list = (st?.accounts ?? []).filter((a) => !a.hidden && a.id !== st.activeId && a.status !== "signedOut");
    if (!list.length) return toast("No other account");
    const el = doc.createElement("div");
    el.className = "cp";
    el.innerHTML = `<style>${COPY_CSS}${PICK_CSS}</style><form novalidate><b>Switch account</b><div class="sub">Opens a new chat with the copied text</div>${list.length > 5 ? '<input class="q" placeholder="Search" autocomplete="off">' : ""}<div class="list"></div><div class="row"><button type="button" data-x>Cancel</button></div></form>`;
    const box = el.querySelector(".list");
    const rows = list.map((a, i) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "acc";
      b.dataset.i = String(i);
      b.innerHTML = '<span class="av"></span><span class="t"><span></span><small></small></span><em></em>';
      const [av, t, plan] = b.children;
      av.textContent = (a.label.trim().charAt(0) || "?").toUpperCase();
      av.style.background = ACCOUNT_COLORS[((a.color ?? 0) % ACCOUNT_COLORS.length + ACCOUNT_COLORS.length) % ACCOUNT_COLORS.length];
      t.children[0].textContent = a.label;
      t.children[1].textContent = a.email ?? "";
      plan.textContent = a.plan ?? "";
      b.dataset.q = `${a.label} ${a.email ?? ""}`.toLowerCase();
      box.append(b);
      return b;
    });
    const close = () => {
      doc.removeEventListener("keydown", key, true);
      el.remove();
    };
    const key = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    const q = el.querySelector(".q");
    q?.addEventListener("input", () => {
      for (const b of rows) b.hidden = !b.dataset.q.includes(q.value.trim().toLowerCase());
    });
    q?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") rows.find((b) => !b.hidden)?.click();
    });
    el.addEventListener("click", async (e) => {
      if (e.target === el || e.target.closest?.("[data-x]")) return close();
      const i = e.target.closest?.(".acc")?.dataset.i;
      if (i === undefined) return;
      close();
      await chrome.storage.local.set({ "cas:handoff": { text, at: Date.now() } });
      void send({ type: "switch", accountId: list[i].id }).catch(() => toast("Switch failed"));
    });
    doc.addEventListener("keydown", key, true);
    root.appendChild(el);
    (q ?? rows[0]).focus();
  };
  const busy = () => !!root.querySelector(".mcp,.pa,.cp");
  const actions = {
    mcp: () => !busy() && void mcpPrompt(root, doc, true),
    prompt: async () => {
      if (!busy() && !(await promptAsk(root, doc))) toast("No saved prompt");
    },
    handoff: () => actions.copy(true),
    copy: async (hand = false, pos = 0, human = false) => {
      if (busy()) return;
      const o = await savedOpts();
      let n = o.n || 10;
      let on = o.last > 0;
      const rows = pos ? ROWS.filter(([k]) => (human ? ["you", "files"] : ["replies", "calls", "results", "files"]).includes(k)) : ROWS;
      const flags = Object.fromEntries(ROWS.map(([k]) => [k, !!o[k]]));
      const el = doc.createElement("div");
      el.className = "cp";
      el.innerHTML = `<style>${COPY_CSS}</style><form novalidate><b>${pos ? "Copy message" : hand ? "Handoff" : "Copy chat"}</b><div class="r"><span class="lbl">Messages</span><div class="seg"><button type="button" data-m="all">All</button><button type="button" data-m="last">Last</button></div><div class="step"><button type="button" data-s="-1" aria-label="Fewer">\u2212</button><span></span><button type="button" data-s="1" aria-label="More">+</button></div></div><div class="pills">${rows.map(([k, t]) => `<button type="button" class="pill" data-k="${k}" aria-pressed="false">${CHECK}${t}</button>`).join("")}</div><div class="row"><button type="button" data-x>Cancel</button><button type="submit">${hand ? "Next" : "Copy"}</button></div></form>`;
      if (pos) el.querySelector(".r").remove();
      const paint = () => {
        for (const b of el.querySelectorAll("[data-m]")) b.setAttribute("aria-pressed", String((b.dataset.m === "last") === on));
        for (const b of el.querySelectorAll("[data-k]")) b.setAttribute("aria-pressed", String(flags[b.dataset.k]));
        el.querySelector(".step")?.toggleAttribute("data-off", !on);
        if (!pos) el.querySelector(".step span").textContent = String(n);
      };
      const bump = (d) => {
        n = Math.min(999, Math.max(1, n + d));
        on = true;
        paint();
      };
      const key = (e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      };
      const close = () => {
        doc.removeEventListener("keydown", key, true);
        el.remove();
      };
      let hold = 0;
      const stop = () => {
        clearTimeout(hold);
        clearInterval(hold);
      };
      doc.addEventListener("keydown", key, true);
      el.addEventListener("pointerdown", (e) => {
        if (e.target === el) return close();
        const d = Number(e.target.closest?.("[data-s]")?.dataset.s);
        if (!d) return;
        bump(d);
        hold = setTimeout(() => (hold = setInterval(() => bump(d), 70)), 350);
      });
      for (const ev of ["pointerup", "pointerleave", "pointercancel"]) el.addEventListener(ev, stop);
      el.addEventListener("click", (e) => {
        const b = e.target.closest?.("button");
        if (!b) return;
        if (b.dataset.x !== undefined) return close();
        if (b.dataset.s) return void (e.detail === 0 && bump(Number(b.dataset.s)));
        if (b.dataset.m) on = b.dataset.m === "last";
        if (b.dataset.k) flags[b.dataset.k] = !flags[b.dataset.k];
        paint();
      });
      el.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const next = { ...OPTS, ...flags, n, last: on ? n : 0 };
        void globalThis.chrome?.storage?.local?.set({ [OPT_KEY]: next });
        close();
        if (pos) void copyMsg(pos, next);
        else if (hand) void pick(next);
        else void run(next);
      });
      paint();
      root.appendChild(el);
      el.querySelector("[type=submit]").focus();
    }
  };
  const openMenu = () => {
    const r = btn.getBoundingClientRect();
    menu = doc.createElement("div");
    menu.className = "cm";
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<style>${MENU_CSS}</style><button role="menuitem" data-a="mcp">MCP</button><button role="menuitem" data-a="prompt">Prompt</button><button role="menuitem" data-a="copy">Copy chat</button><button role="menuitem" data-a="handoff">Handoff</button>`;
    menu.style.top = `${r.bottom + 6}px`;
    menu.style.right = `${Math.max(8, innerWidth - r.right)}px`;
    menu.addEventListener("click", (e) => {
      const a = e.target.closest?.("button")?.dataset.a;
      if (!a) return;
      closeMenu();
      void actions[a]();
    });
    root.appendChild(menu);
    doc.addEventListener("pointerdown", outside, true);
    doc.addEventListener("keydown", escape, true);
    btn.setAttribute("aria-expanded", "true");
    menu.querySelector("button").focus();
  };
  const mount = () => {
    const files = doc.querySelector('[data-testid="wiggle-controls-actions-toggle"]');
    const anchor = files || doc.querySelector('[data-testid="wiggle-controls-actions-share"]') || doc.querySelector('[data-action="incognito"]') || doc.querySelector('[data-testid="customize-page"] header button[aria-label="More options"]');
    if (!anchor || doc.querySelector("[data-swatcher-copy]")) return;
    const b = (files || doc.querySelector('[data-testid="side-panel-toggle"]') || anchor).cloneNode(false);
    for (const a of ["id", "href", "data-testid", "aria-pressed", "data-state", "aria-expanded"]) b.removeAttribute(a);
    b.setAttribute("data-swatcher-copy", "1");
    b.setAttribute("data-action", "swatcher-menu");
    b.setAttribute("data-tip", "Swatcher");
    b.setAttribute("aria-label", "Swatcher");
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    b.innerHTML = ICON;
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (menu) closeMenu();
      else openMenu();
    });
    closeMenu();
    btn = b;
    anchor.before(b);
  };
  const copyMsg = async (pos, o = ALL) => {
    try {
      const d = await load();
      const m = d?.all[pos - 1];
      const text = m && render([m], o)[0]?.replace(/^## \w+\n/, "");
      if (!text) return toast("Nothing to copy");
      await writeClipboard(text);
      toast("Message copied");
    } catch (e) {
      toast(`Copy failed${/^\d+$/.test(e?.message) ? ` (${e.message})` : ""}`);
    }
  };
  const wire = (b, art) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pos = Number(art?.dataset.messagePosition);
      if (pos) void actions.copy(false, pos, art.dataset.perfRow === "human");
    });
  const copyBtn = () => {
    const t = doc.querySelector('[data-testid="action-bar-copy"]');
    const b = t ? t.cloneNode(true) : doc.createElement("button");
    if (t) {
      for (const a of ["id", "data-testid", "data-action", "data-state", "aria-expanded"]) b.removeAttribute(a);
      b.style.display = "";
    } else {
      b.type = "button";
      b.setAttribute("aria-label", "Copy");
      b.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:inherit;opacity:.7;cursor:pointer";
      b.innerHTML = MSG_ICON;
    }
    b.setAttribute("data-swatcher-msg", "1");
    return b;
  };
  const mountMsg = () => {
    for (const bar of doc.querySelectorAll('[data-testid="message-actions"],[data-testid="user-message-actions"]')) {
      const src = bar.querySelector('[data-testid="action-bar-copy"]');
      if (!src) continue;
      if (!bar.querySelector("[data-swatcher-msg]")) {
        const b = copyBtn();
        wire(b, bar.closest("article"));
        src.after(b);
      }
      src.style.display = "none";
    }
    for (const w of doc.querySelectorAll('article [data-testid="message-warning"]')) {
      const art = w.closest("article");
      if (art.querySelector('[data-testid$="message-actions"],[data-swatcher-msg]')) continue;
      const b = copyBtn();
      b.removeAttribute("data-swatcher-msg");
      wire(b, art);
      const row = doc.createElement("div");
      row.setAttribute("data-swatcher-msg", "1");
      row.style.cssText = "display:flex;padding:4px 0";
      row.append(b);
      w.before(row);
    }
  };
  const mountAll = () => {
    mount();
    mountMsg();
  };
  onDomChange(doc, doc.defaultView ?? window, mountAll);
  mountAll();
}
