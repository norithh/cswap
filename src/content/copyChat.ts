import { onDomChange } from "./domWatch";
import { orgId } from "./org";
import { mcpPrompt } from "./mcpPrompt";
import { promptAsk } from "./promptAsk";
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

function blockText(b) {
  if (b.type === "text") return b.text;
  if (b.type === "tool_use") return `**Tool call: ${b.name ?? "unknown"}**\n${fence(asText(b.input))}`;
  if (b.type === "tool_result") return `**Tool result${b.name ? `: ${b.name}` : ""}${b.is_error ? " (error)" : ""}**\n${fence(asText(b.content))}`;
  return "";
}

function draftText() {
  const box: any = document.querySelector('div[contenteditable="true"]');
  return String(box?.innerText ?? "").trim();
}

async function chatText() {
  const id = location.pathname.match(/\/chat\/([0-9a-f-]{36})/)?.[1];
  if (!id) return null;
  const org = await orgId();
  const res = await fetch(`/api/organizations/${org}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`);
  if (!res.ok) throw new Error(String(res.status));
  const c = await res.json();
  const byId = new Map<string, any>(c.chat_messages.map((m) => [m.uuid, m]));
  const branch = [];
  for (let m = byId.get(c.current_leaf_message_uuid); m; m = byId.get(m.parent_message_uuid)) branch.unshift(m);
  const msgs = branch.length ? branch : [...c.chat_messages].sort((a, b) => a.index - b.index);
  const parts = msgs.map((m) => {
    const body = m.content ? m.content.map(blockText).filter(Boolean).join("\n\n") : m.text || "";
    const files = (m.attachments ?? []).map((a) => `[${a.file_name}]\n${a.extracted_content ?? ""}`);
    const text = [body, ...files].filter(Boolean).join("\n\n");
    return text && `## ${m.sender === "human" ? "Human" : "Assistant"}\n${text}`;
  }).filter(Boolean);
  const draft = draftText();
  const tail = draft ? `\n## Draft (unsent)\n${draft}\n` : "";
  return `# ${c.name}\n\n${parts.join("\n\n")}\n${tail}`;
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
  const run = async () => {
    try {
      const text = await chatText();
      if (!text) return toast("Open a chat first");
      await writeClipboard(text);
      toast("Chat copied");
    } catch (e) {
      toast(`Copy failed${/^\d+$/.test(e?.message) ? ` (${e.message})` : ""}`);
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
  const busy = () => !!root.querySelector(".mcp,.pa");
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
