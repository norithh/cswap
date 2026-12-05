import { onDomChange } from "./domWatch";
import { mcpPrompt } from "./mcpPrompt";
import { promptAsk } from "./promptAsk";
const CSS = ".cc{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:#232428;color:#ece8df;border:1px solid rgba(236,232,223,.16);font:13px system-ui,sans-serif}";
const OPT_CSS = ".co{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);font:430 14px/20px var(--cds-font-sans,system-ui),system-ui,sans-serif}.co form{min-width:260px;padding:20px;box-sizing:border-box;border-radius:14px;background:var(--cds-surface-2,#1f1f1f);color:var(--cds-text-primary,#ededed);border:1px solid var(--cds-border-line,rgba(255,255,255,.12));box-shadow:0 8px 24px rgba(0,0,0,.32);display:flex;flex-direction:column;gap:12px}.co b{font-size:16px}.co label{display:flex;align-items:center;gap:10px;cursor:pointer}.co input{appearance:none;position:relative;flex:none;width:18px;height:18px;margin:0;border-radius:5px;border:1.5px solid var(--cds-border-line,rgba(255,255,255,.3));background:transparent;cursor:pointer;transition:background .12s,border-color .12s}.co input:checked{background:var(--cds-text-primary,#ededed);border-color:transparent}.co input:checked::after{content:'';position:absolute;left:5px;top:1.5px;width:4px;height:9px;border:solid var(--cds-surface-2,#1f1f1f);border-width:0 2px 2px 0;transform:rotate(45deg)}.co input:focus-visible{outline:2px solid var(--cds-text-primary,#ededed);outline-offset:2px}.co .r{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}.co button{height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--cds-border-line,rgba(255,255,255,.16));background:transparent;color:inherit;font:inherit;cursor:pointer}.co button[type=submit]{background:var(--cds-text-primary,#ededed);color:var(--cds-surface-2,#1f1f1f);border-color:transparent}";

const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}\u2026` : t);
function block(b) {
  if (b.type === "text") return b.text;
  if (b.type === "thinking") {
    const t = b.thinking || b.summaries?.map((x) => x.summary).join(" ") || "";
    return t ? `> thinking: ${t.replace(/\n/g, "\n> ")}` : "";
  }
  if (b.type === "image") return "[image]";
  if (b.type === "tool_use") return `[tool: ${b.name}] ${cut(JSON.stringify(b.input ?? {}), 1000)}`;
  if (b.type === "tool_result") {
    const out = Array.isArray(b.content) ? b.content.map((x) => x.text ?? "").join("\n") : String(b.content ?? "");
    return `[result${b.is_error ? " error" : ""}] ${cut(out, 1500)}`;
  }
  return "";
}

async function chatText(o) {
  const id = location.pathname.match(/\/chat\/([0-9a-f-]{36})/)?.[1];
  if (!id) return null;
  const org = document.cookie.match(/(?:^|; )lastActiveOrg=([^;]+)/)?.[1];
  const res = await fetch(`/api/organizations/${org}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`);
  if (!res.ok) throw new Error(String(res.status));
  const c = await res.json();
  const byId = new Map<string, any>(c.chat_messages.map((m) => [m.uuid, m]));
  const branch = [];
  for (let m = byId.get(c.current_leaf_message_uuid); m; m = byId.get(m.parent_message_uuid)) branch.unshift(m);
  const msgs = branch.length ? branch : [...c.chat_messages].sort((a, b) => a.index - b.index);
  const parts = msgs.map((m) => {
    const kind = (b) => (b.type === "tool_use" || b.type === "tool_result" ? "tools" : b.type === "image" ? "images" : "messages");
    const body = m.content ? m.content.filter((b) => o[kind(b)]).map(block).filter(Boolean).join("\n\n") : o.messages ? m.text || "" : "";
    const files = o.messages ? (m.attachments ?? []).map((a) => `[${a.file_name}]\n${a.extracted_content ?? ""}`) : [];
    const images = o.images ? (m.files ?? m.files_v2 ?? []).filter((f) => f.file_kind === "image").map((f) => `[image: ${f.file_name}]`) : [];
    const text = [body, ...files, ...images].filter(Boolean).join("\n\n");
    return text && `## ${m.sender === "human" ? "Human" : "Assistant"}\n${text}`;
  }).filter(Boolean);
  const tools = o.tools && msgs.some((m) => m.content?.some((b) => b.type === "tool_use" || b.type === "tool_result"));
  const note = tools ? "Note: the [tool] and [result] lines below are background detail. Treat them as low priority and focus on the Human and Assistant messages.\n\n" : "";
  return `${note}# ${c.name}\n\n${parts.join("\n\n")}\n`;
}

export function copyChat(root, doc) {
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
  const choose = () => new Promise<any>((resolve) => {
    const el = doc.createElement("div");
    el.className = "co";
    const box = (k, t) => `<label><input type="checkbox" name="${k}">${t}</label>`;
    el.innerHTML = `<style>${OPT_CSS}</style><form><b>Copy chat</b>${box("messages", "Messages")}${box("tools", "Tool calls")}${box("images", "Images")}<div class="r"><button type="button">Cancel</button><button type="submit">Copy</button></div></form>`;
    const form = el.querySelector("form");
    const saved = { messages: true, tools: true, images: true };
    for (const k in saved) form.elements[k].checked = saved[k];
    void chrome.storage.local.get("cas:copyOpts").then((got) => {
      for (const k in saved) form.elements[k].checked = got["cas:copyOpts"]?.[k] ?? saved[k];
    });
    const done = (v) => {
      el.remove();
      resolve(v);
    };
    el.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") done(null);
    });
    el.addEventListener("pointerdown", (e) => { if (e.target === el) done(null); });
    el.querySelector("button[type=button]").addEventListener("click", () => done(null));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const o = Object.fromEntries(["messages", "tools", "images"].map((k) => [k, form.elements[k].checked]));
      void chrome.storage.local.set({ "cas:copyOpts": o });
      done(o);
    });
    root.appendChild(el);
    el.querySelector("button[type=submit]").focus();
  });
  const run = async () => {
    try {
      const o = await choose();
      if (!o) return;
      if (!o.messages && !o.tools && !o.images) return toast("Nothing selected");
      const text = await chatText(o);
      if (!text) return toast("Open a chat first");
      await navigator.clipboard.writeText(text);
      toast("Chat copied");
    } catch {
      toast("Copy failed");
    }
  };
  const ICON = '<span aria-hidden="true" style="display:inline-flex;font-size:calc(1.25rem * var(--cds-rem-scale, 1))"><svg width="1em" height="1em" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><mask id="cswap-gap" maskUnits="userSpaceOnUse"><rect width="20" height="20" fill="#fff"/><g stroke="#000" stroke-width="4.5"><circle cx="7.25" cy="7" r="2.75"/><path d="M2.5 16.25a4.75 4.5 0 0 1 9.5 0"/></g></mask><g mask="url(#cswap-gap)"><circle cx="13.5" cy="7" r="2.25"/><path d="M10 16.25a3.75 3.75 0 0 1 7.5 0"/></g><circle cx="7.25" cy="7" r="2.75"/><path d="M2.5 16.25a4.75 4.5 0 0 1 9.5 0"/></svg></span>';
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
  const busy = () => !!root.querySelector(".mcp,.pa,.co");
  const actions = {
    mcp: () => !busy() && void mcpPrompt(root, doc, true),
    prompt: async () => {
      if (!busy() && !(await promptAsk(root, doc))) toast("No saved prompt");
    },
    copy: () => void run()
  };
  const openMenu = () => {
    const r = btn.getBoundingClientRect();
    menu = doc.createElement("div");
    menu.className = "cm";
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<style>${MENU_CSS}</style><button role="menuitem" data-a="mcp">MCP</button><button role="menuitem" data-a="prompt">Prompt</button><button role="menuitem" data-a="copy">Copy chat</button>`;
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
    const anchor = files || doc.querySelector('[data-testid="wiggle-controls-actions-share"]') || doc.querySelector('[data-action="incognito"]');
    if (!anchor || doc.querySelector("[data-cswap-copy]")) return;
    const b = (files || doc.querySelector('[data-testid="side-panel-toggle"]') || anchor).cloneNode(false);
    for (const a of ["href", "data-testid", "aria-pressed", "data-state", "aria-expanded"]) b.removeAttribute(a);
    b.setAttribute("data-cswap-copy", "1");
    b.setAttribute("data-action", "cswap-menu");
    b.setAttribute("data-tip", "Cswap");
    b.setAttribute("aria-label", "Cswap");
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
  onDomChange(doc, doc.defaultView ?? window, mount);
  mount();
}
