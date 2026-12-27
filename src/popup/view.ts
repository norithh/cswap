import { formatAge } from '../shared/usageFormat';
import { esc } from '../shared/html';
import { formatReset, levelOf, resetTitle } from '../shared/usageFormat';
import { avatarHtml } from '../shared/html';
import { findEmail } from './email';
import { cachedIcon } from './icons';
import { CLAUDE } from './sites';

var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
var labelOf = (s, id) => s.accounts.find((a) => a.id === id)?.label ?? "account";
var overlay = (title, inner, close = "", cls = "") => `<div class="modal"><div class="scrim"${close ? ` data-action="${close}"` : ""}></div><div class="dialog${cls ? ` ${cls}` : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${inner}</div></div>`;
function usageLine(a, s, now) {
  const snap = s.usage[a.id];
  if (!snap || snap.limits.length === 0) return "";
  const active = a.id === s.activeId;
  const l = snap.limits.filter((x) => formatReset(x.resetsAt, now)).sort((a, b) => b.percent - a.percent)[0];
  if (!l) return "";
  const items = `<span class="u ${levelOf(l.percent)}"><span class="num">Limit resets ${esc(formatReset(l.resetsAt, now))}</span></span>`;
  const asOf = active ? "" : ` \xB7 as of ${formatAge(now - snap.fetchedAt)}`;
  return `<span class="usage${active ? "" : " stale"}" title="${esc(resetTitle(snap.limits, now) + asOf)}">${items}</span>`;
}
export function menu(a, s, v) {
  return `<div class="menu" role="menu">${a.id === s.activeId ? `<button role="menuitem" data-action="reload" data-id="${esc(a.id)}">Reload</button>` : ""}<button role="menuitem" data-action="edit" data-id="${esc(a.id)}">Edit</button><button role="menuitem" data-action="signin" data-id="${esc(a.id)}">Log in again</button><button role="menuitem" data-action="exportOpen" data-id="${esc(a.id)}">Export</button><button role="menuitem" data-action="restrict" data-id="${esc(a.id)}">${a.hidden ? "Unrestrict" : "Restrict"}</button><button role="menuitem" data-action="preview" data-id="${esc(a.id)}">Note preview: ${a.notePreview === false ? "off" : "on"}</button><button role="menuitem" class="danger" data-action="remove" data-id="${esc(a.id)}">${v.confirmRemoveId === a.id ? "Click again to delete" : "Delete"}</button></div>`;
}
function editDialog(a) {
  return `<div class="modal"><div class="scrim" data-action="editClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="Edit account"><h2>Edit account</h2><label class="field"><span class="muted">Name</span><input class="input" id="e-name" maxlength="32" value="${esc(a.label)}" placeholder="${esc(a.name && a.name !== a.email ? a.name : a.label)}"><span class="hint">Leave empty to use your claude.ai name</span></label><label class="field"><span class="muted">Notes</span><textarea class="input notes" id="e-note" rows="4" maxlength="2000" placeholder="Notes">${esc(a.note ?? "")}</textarea></label><div class="actions"><button class="btn" data-action="editClose">Cancel</button><button class="btn primary" data-action="editSave" data-id="${esc(a.id)}">Save</button></div></div></div>`;
}
export function row(a, s, now, v) {
  const active = a.id === s.activeId;
  const open = v.menuId === a.id;
  const signedOut = a.status === "signedOut";
  const tag = s.switchingTo === a.id ? `<span class="spinner" aria-label="Switching"></span>` : active ? `<svg class="tick" width="16" height="16" viewBox="0 0 16 16" aria-label="Active"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : "";
  const out = signedOut ? `<span class="badge out">Signed out</span>` : "";
  const restricted = a.hidden ? `<span class="restricted">Restricted</span>` : "";
  const note = a.note && a.notePreview !== false ? `<span class="note-line">${esc(a.note)}</span>` : "";
  const sub = signedOut ? `<span class="email" title="Click to sign in again">${esc(a.email)}</span>` : `<span class="email">${esc(a.email)} \xB7 ${esc(a.plan)}</span>`;
  const more = `<button class="btn ghost icon more" data-action="menu" data-id="${esc(a.id)}" aria-label="Options for ${esc(a.label)}" aria-haspopup="menu" aria-expanded="${open}"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3" fill="currentColor"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="12.5" cy="8" r="1.3" fill="currentColor"/></svg></button>`;
  return `<div class="acct${active ? " active" : ""}${open ? " open" : ""}"><div class="row"><button class="main" data-action="${signedOut ? "signin" : "switch"}" data-id="${esc(a.id)}">${avatarHtml(a.label, a.color)}<span class="who"><span class="name"><span class="label">${esc(a.label)}</span>${tag}${out}${restricted}</span>${sub}${note}</span><span class="side">${signedOut ? "" : usageLine(a, s, now)}</span></button><span class="menuwrap">${more}${open ? menu(a, s, v) : ""}</span></div></div>`;
}
function notesPanel(v) {
  if (!v.notesOpen) return `<button class="drawer-tab" data-action="notesToggle" aria-label="Open notes" title="Notes"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  return `<aside class="drawer"><div class="dhead"><h2>Notes</h2><button class="btn ghost" data-action="notesToggle" aria-label="Close notes"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div><textarea class="input" id="gen-notes" placeholder="General notes, not tied to any account" aria-label="General notes">${esc(v.notes ?? "")}</textarea></aside>`;
}
function exportPanel(v) {
  const confirm = v.pass ? `<input class="input" type="password" id="exp-pass2" autocomplete="new-password" placeholder="Confirm password" aria-label="Confirm password" value="${esc(v.pass2 ?? "")}">` : "";
  const err = v.exportMsg ? `<p class="err hint">${esc(v.exportMsg)}</p>` : "";
  return `<div class="modal"><div class="scrim" data-action="exportClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="Export data"><div class="dtitle"><h2>Export</h2><p class="sub">${v.exportId ? "This account's saved login." : "All websites and logins, notes, MCP and prompt."}</p></div><label class="field"><span class="muted">Password</span><input class="input" type="password" id="exp-pass" autocomplete="new-password" placeholder="Optional" value="${esc(v.pass ?? "")}">${confirm}${v.pass ? `<span class="hint">The file is encrypted. You need this password to import it.</span>` : ""}</label>${err}<div class="actions"><button class="btn ghost lead" data-action="exportCopy">Copy text</button><button class="btn" data-action="exportClose">Cancel</button><button class="btn primary" data-action="exportRun">Download</button></div></div></div>`;
}
function importChoosePanel(v) {
  const err = v.exportMsg ? `<p class="err hint">${esc(v.exportMsg)}</p>` : "";
  const paste = v.importTab === "paste";
  const tab = (value, text) => `<button data-action="importTab" data-value="${value}" aria-pressed="${(value === "paste") === paste}">${text}</button>`;
  const body = paste ? `<textarea class="input" id="imp-text" aria-label="Pasted export" placeholder="Paste the exported text" spellcheck="false">${esc(v.importText ?? "")}</textarea>` : `<button class="drop" data-action="importFile"><strong>Choose a file</strong><span class="muted">or drop it here</span></button>`;
  const go = paste ? `<button class="btn primary" data-action="importTextRun">Import</button>` : "";
  return `<div class="modal"><div class="scrim" data-action="exportClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="Import"><div class="dtitle"><h2>Import</h2><p class="sub">Restore accounts from an export.</p></div><div class="seg tabs" role="group" aria-label="Import source">${tab("upload", "Upload")}${tab("paste", "Paste")}</div>${body}${err}<div class="actions"><button class="btn" data-action="exportClose">Cancel</button>${go}</div></div></div>`;
}
function importPanel(v) {
  const err = v.exportMsg ? `<p class="err hint">${esc(v.exportMsg)}</p>` : "";
  return `<div class="modal"><div class="scrim" data-action="exportClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="Import"><div class="dtitle"><h2>Import</h2><p class="sub">This file is encrypted. Enter the password used to export it.</p></div><input class="input" type="password" id="imp-pass" aria-label="Password" placeholder="Password">${err}<div class="actions"><button class="btn" data-action="exportClose">Cancel</button><button class="btn primary" data-action="importRun">Import</button></div></div></div>`;
}
function mcpPanel(v) {
  return `<div class="modal"><div class="scrim" data-action="exportClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="MCP"><h2>MCP</h2><input class="input" id="mcp-name" aria-label="Name" placeholder="Name" value="${esc(v.mcpName ?? "")}"><input class="input" type="url" id="mcp-url" aria-label="Link" placeholder="Link" value="${esc(v.mcp ?? "")}"><div class="actions"><button class="btn" data-action="exportClose">Cancel</button><button class="btn primary" data-action="mcpSave">Save</button></div></div></div>`;
}
function promptPanel(v) {
  return `<div class="modal"><div class="scrim" data-action="exportClose"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="Prompt"><h2>Prompt</h2><textarea class="input" id="prompt-text" aria-label="Prompt" placeholder="Default prompt">${esc(v.prompt ?? "")}</textarea><div class="actions"><button class="btn" data-action="exportClose">Cancel</button><button class="btn primary" data-action="promptSave">Save</button></div></div></div>`;
}
function renderSettings(s, v) {
  const trash = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5 5 13h6l.5-8.5"/></svg>`;
  const siteRows = v.sites.list.map((x) => {
    const sure = v.confirmRemoveId === `@site:${x.domain}`;
    return `<div class="prefrow siterow"><span class="name">${favicon(v, x.domain)}<span class="who"><span class="label">${esc(x.name)}</span>${x.name !== x.domain ? `<span class="email">${esc(x.domain)}</span>` : ""}</span></span><button class="btn ghost del${sure ? " sure" : ""}" data-action="remove" data-id="@site:${esc(x.domain)}" aria-label="Delete ${esc(x.name)}" title="Delete website">${sure ? "Delete?" : trash}</button></div>`;
  }).join("") || `<div class="prefrow empty-row"><span class="muted">No websites yet</span></div>`;
  const sites = `<section class="sect"><div class="sechead"><h3>Websites</h3><button class="btn ghost" data-action="siteDialog" data-value="add">+ Add</button></div><div class="card">${siteRows}</div></section>`;
  const seg = (pref, options, current) => `<div class="seg" role="group" aria-label="${pref}">${options.map(([value, text]) => `<button data-action="pref" data-pref="${pref}" data-value="${value}" aria-pressed="${value === current}">${text}</button>`).join("")}</div>`;
  return overlay("Settings", `<div class="card"><div class="prefrow"><span>Theme</span>${seg("theme", [["system", "System"], ["dark", "Dark"], ["light", "Light"]], s.prefs.theme)}</div><div class="prefrow"><span>Switcher on claude.ai</span><button class="switch" role="switch" data-action="toggle" data-pref="inPageSwitcher" aria-checked="${s.prefs.inPageSwitcher}" aria-label="Switcher on claude.ai"></button></div><div class="prefrow"><span>MCP</span><div class="seg"><button data-action="mcpOpen">${v.mcp ? "Edit" : "Add"}</button></div></div><div class="prefrow"><span>Prompt</span><div class="seg"><button data-action="promptOpen">${v.prompt ? "Edit" : "Add"}</button></div></div><div class="prefrow"><span>Backup</span><div class="seg" role="group" aria-label="Backup"><button data-action="exportOpen">Export</button><button data-action="import">Import</button></div></div></div>${sites}<div class="actions"><button class="btn" data-action="back">Done</button></div>`, "back", "wide") + `${v.exportOpen ? exportPanel(v) : ""}${v.importOpen ? importChoosePanel(v) : ""}${v.importFile ? importPanel(v) : ""}${v.promptOpen ? promptPanel(v) : ""}${v.mcpOpen ? mcpPanel(v) : ""}`;
}
var TICK = `<svg class="tick" width="16" height="16" viewBox="0 0 16 16" aria-label="Active"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
var icon = (d) => `<span class="mi"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></span>`;
var favicon = (v, domain) => `<img class="fav" src="${esc(v.icons[domain] ?? cachedIcon(domain))}" width="22" height="22" alt="">`;
function siteMenu(v) {
  const { selected, list } = v.sites;
  const name = selected === CLAUDE ? CLAUDE : list.find((x) => x.domain === selected)?.name ?? selected;
  const open = v.menuId === "@sites";
  const item = (domain, label) => `<button role="menuitemradio" aria-checked="${domain === selected}" data-action="siteSelect" data-id="${esc(domain)}">${favicon(v, domain)}<span class="label">${esc(label)}</span>${domain === selected ? TICK : ""}</button>`;
  const del = selected === CLAUDE ? "" : `<button role="menuitem" class="danger" data-action="remove" data-id="@site:${esc(selected)}">${icon("M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5 5 13h6l.5-8.5")}${v.confirmRemoveId === `@site:${selected}` ? "Click again to delete" : "Delete website"}</button>`;
  const items = open ? `<div class="menu sites" role="menu">${item(CLAUDE, CLAUDE)}${list.map((x) => item(x.domain, x.name)).join("")}<hr><button role="menuitem" data-action="siteDialog" data-value="add">${icon("M8 3v10M3 8h10")}Add website</button>${del}</div>` : "";
  return `<div class="menuwrap sitewrap"><h1><button class="sitebtn" data-action="menu" data-id="@sites" aria-haspopup="menu" aria-expanded="${open}"><span class="label">${esc(name)}</span><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></h1>${items}</div>`;
}
function siteRow(a, site, v) {
  const active = a.id === site.activeId;
  const open = v.menuId === a.id;
  const more = `<button class="btn ghost icon more" data-action="menu" data-id="${esc(a.id)}" aria-label="Options for ${esc(a.label)}" aria-haspopup="menu" aria-expanded="${open}"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3" fill="currentColor"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="12.5" cy="8" r="1.3" fill="currentColor"/></svg></button>`;
  const items = open ? `<div class="menu" role="menu"><button role="menuitem" data-action="siteDialog" data-value="renameAccount" data-id="${esc(a.id)}">Rename</button><button role="menuitem" class="danger" data-action="remove" data-id="${esc(a.id)}">${v.confirmRemoveId === a.id ? "Click again to delete" : "Delete"}</button></div>` : "";
  const email = findEmail(a.cookies);
  const sub = email ? `<span class="email">${esc(email)}</span>` : "";
  return `<div class="acct${active ? " active" : ""}"><div class="row"><button class="main" data-action="siteSwitch" data-id="${esc(a.id)}">${avatarHtml(a.label, a.color)}<span class="who"><span class="name"><span class="label">${esc(a.label)}</span>${active ? TICK : a.id === site.previousId ? `<span class="previous">Previous</span>` : ""}</span>${sub}</span></button><span class="menuwrap">${more}${items}</span></div></div>`;
}
function siteDialog(v) {
  const kind = v.siteDialog;
  if (!kind) return "";
  const site = v.sites.list.find((x) => x.domain === v.sites.selected);
  const input = (id, label, placeholder, value = "") => `<input class="input" id="${id}" aria-label="${label}" placeholder="${placeholder}" maxlength="64" autocomplete="off" spellcheck="false" value="${esc(value)}">`;
  const err = v.siteError ? `<p class="err hint" role="alert">${esc(v.siteError)}</p>` : "";
  if (kind === "account") return overlay("Add account", `${input("acc-name", "Account name", "Name (optional)\u2026")}<button class="btn primary" data-action="siteFresh">Open ${esc(v.sites.selected)} login</button><button class="btn" data-action="siteSave">Use current account</button><button class="btn" data-action="importAdd">Import</button>${err}<button class="btn ghost" data-action="exportClose">Cancel</button>`, "exportClose");
  const [title, body, action, go] = {
    add: ["Add website", input("site-url", "Website", "example.com\u2026") + input("site-name", "Name", "Name (optional)\u2026"), "siteAdd", "Add"],
    renameAccount: ["Rename account", input("acc-name", "Name", "Name\u2026", site?.accounts.find((a) => a.id === v.editId)?.label), "siteAccountSave", "Save"]
  }[kind];
  return overlay(title, `${body}${err}<div class="actions"><button class="btn" data-action="exportClose">Cancel</button><button class="btn primary" data-action="${action}">${go}</button></div>`, "exportClose");
}
function renderList(s, v, now, error) {
  const claude = v.sites.selected === CLAUDE;
  const site = v.sites.list.find((x) => x.domain === v.sites.selected);
  const add = claude ? `data-action="addIntro"` : `data-action="siteDialog" data-value="account"`;
  const top = `<div class="titlebar">${siteMenu(v)}<div class="actions"><button class="btn ghost" data-action="settings">Settings</button><button class="btn primary" ${add}>Add account</button></div></div>`;
  const alert = error ? `<div class="error" role="alert">${esc(error)}</div>` : "";
  const status = !claude ? "" : s.switchingTo ? `<div class="status">Switching to ${esc(labelOf(s, s.switchingTo))}</div>` : s.lastSwitch && now - s.lastSwitch.at < 1e4 ? `<div class="status">${s.lastSwitch.reloadedTabs > 0 ? `Switched and reloaded ${plural(s.lastSwitch.reloadedTabs, "claude.ai tab")}` : "Switched"}</div>` : "";
  const rows = claude ? s.accounts.map((a) => row(a, s, now, v)) : (site?.accounts ?? []).map((a) => siteRow(a, site, v));
  const body = rows.length ? `<div class="card">${rows.join("")}</div>` : `<div class="card empty"><p>No accounts yet</p></div>`;
  const editing = claude && s.accounts.find((a) => a.id === v.editId);
  const inSettings = v.screen === "settings";
  return top + alert + status + body + (editing ? editDialog(editing) : "") + siteDialog(v) + notesPanel(v) + (!inSettings && v.exportOpen ? exportPanel(v) : "") + (!inSettings && v.importFile ? importPanel(v) : "") + (v.screen === "list" && v.importOpen ? importChoosePanel(v) : "");
}
function renderAddIntro() {
  return overlay("Add account", `<button class="btn primary" data-action="addStart">Open claude.ai login</button><button class="btn" data-action="addCurrent">Use current account</button><button class="btn" data-action="importAdd">Import</button><button class="btn ghost" data-action="back">Cancel</button>`, "back");
}
function renderAdd(s) {
  const a = s.add;
  const target = s.accounts.find((x) => x.id === a.targetAccountId);
  switch (a.phase) {
    case "waitingLogin": {
      const hint = a.message ? `<p class="err">${esc(a.message)}</p>` : ``;
      return overlay("Add account", `<p><span class="spinner"></span>&nbsp; Waiting for you to sign in${target ? ` as ${esc(target.email)}` : ""}</p>${hint}<div class="actions"><button class="btn" data-action="addCancel">Cancel</button></div>`);
    }
    case "mismatch":
      return overlay("Different account", `<p>${esc(a.mismatchEmail ?? "")}<br><span class="muted">Expected ${esc(target?.email ?? "another account")}</span></p><div class="actions"><button class="btn" data-action="mismatchCancel">Cancel</button><button class="btn primary" data-action="mismatchAdd">Add account</button></div>`);
    case "error":
      return overlay("Add account", `<p class="err">${esc(a.message ?? "")}</p><div class="actions"><button class="btn" data-action="addDismiss">Close</button></div>`, "addDismiss");
    default:
      return "";
  }
}
var toastHtml = (v) => v.toast ? `<div class="toast" role="status">${esc(v.toast)}</div>` : "";
export function render(s, v, now, localError = null) {
  return renderScreen(s, v, now, localError) + toastHtml(v);
}
function renderScreen(s, v, now, localError) {
  const err = localError ?? s.error;
  const over = s.add.phase !== "idle" ? renderAdd(s) : v.screen === "addIntro" ? renderAddIntro() : v.screen === "settings" ? renderSettings(s, v) : "";
  return renderList(s, v, now, err) + over;
}
