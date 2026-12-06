import { render } from './view';
import { exportAll, importAll } from './exporter';

function applyPrefs(doc, s) {
  const html = doc.documentElement;
  if (s.prefs.theme === "system") html.removeAttribute("data-theme");
  else html.setAttribute("data-theme", s.prefs.theme);
}
export function mount(root, send, initial, now = Date.now) {
  let state = initial;
  let failure = null;
  const view = { screen: "list", confirmRemoveId: null, editId: null, menuId: null, notes: "", notesOpen: false, exportOpen: false, exportId: null, importOpen: false, importTab: "upload", importText: "", importFile: null, pass: "", pass2: "", exportMsg: "", toast: "", mcp: "", mcpName: "", prompt: "", mcpOpen: false, promptOpen: false };
  let toastTimer = 0;
  root.addEventListener("input", (e) => {
    if (e.target.id === "mcp-name") view.mcpName = e.target.value;
    if (e.target.id === "mcp-url") view.mcp = e.target.value;
    if (e.target.id === "prompt-text") view.prompt = e.target.value;
    if (e.target.id === "imp-text") view.importText = e.target.value;
  });
  void globalThis.chrome?.storage?.local.get(["cas:mcp", "cas:mcpName", "cas:prompt"]).then((got: any) => {
    view.prompt = got["cas:prompt"] ?? "";
    view.mcp = got["cas:mcp"] ?? "";
    view.mcpName = got["cas:mcpName"] ?? "";
    if (view.screen === "settings") draw();
  });
  const toast = (msg) => {
    view.toast = msg;
    draw();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      view.toast = "";
      draw();
    }, 2500);
  };
  const takeImport = async (text) => {
    try {
      const file = JSON.parse(text);
      if (file.encrypted) {
        view.importFile = file;
        view.importOpen = false;
        view.importText = "";
        view.exportMsg = "";
        draw();
        root.querySelector("#imp-pass")?.focus();
        return;
      }
      await importAll(file, null);
      location.reload();
    } catch {
      view.exportMsg = "Could not import that";
      draw();
    }
  };
  const closeDialogs = () => {
    if (view.promptOpen || view.mcpOpen) void chrome.storage.local.get(["cas:mcp", "cas:mcpName", "cas:prompt"]).then((got: any) => {
      view.prompt = got["cas:prompt"] ?? "";
      view.mcp = got["cas:mcp"] ?? "";
      view.mcpName = got["cas:mcpName"] ?? "";
      draw();
    });
    view.promptOpen = view.mcpOpen = view.exportOpen = false;
    view.exportId = null;
    view.importOpen = false;
    view.importTab = "upload";
    view.importText = "";
    view.importFile = null;
    view.pass = view.pass2 = view.exportMsg = "";
  };
  const doc = root.ownerDocument;
  const NOTES_KEY = "cswap:notes";
  const saveNotes = () => void chrome.storage?.local.set({ [NOTES_KEY]: { text: view.notes, open: view.notesOpen } });
  let notesTimer = 0;
  void chrome.storage?.local.get(NOTES_KEY).then((got) => {
    const n = got[NOTES_KEY] as any;
    if (!n) return;
    view.notes = String(n.text ?? "");
    view.notesOpen = Boolean(n.open);
    draw();
  });
  let lastHtml = null;
  const selectorOf = (el) => {
    const q = (v) => v.replace(/["\\]/g, "\\$&");
    if (el.id) return `#${el.id}`;
    const action = el.dataset.action;
    if (!action) return null;
    return ["id", "pref", "value"].reduce(
      (sel, k) => el.dataset[k] !== void 0 ? `${sel}[data-${k}="${q(el.dataset[k])}"]` : sel,
      `[data-action="${q(action)}"]`
    );
  };
  const draw = () => {
    applyPrefs(doc, state);
    const html = render(state, view, now(), failure);
    if (html === lastHtml) return;
    const active = doc.activeElement instanceof HTMLElement && root.contains(doc.activeElement) ? doc.activeElement : null;
    const sel = active ? selectorOf(active) : null;
    const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? { start: active.selectionStart, end: active.selectionEnd } : null;
    const typed = [...root.querySelectorAll("input[id], textarea[id]")].filter((el) => el.value !== el.defaultValue).map((el) => [el.id, el.value]);
    root.innerHTML = html;
    lastHtml = html;
    for (const [id, value] of typed) {
      const el = root.querySelector(`#${id}`);
      if (el) el.value = value;
    }
    const next = sel ? root.querySelector(sel) : null;
    if (!next) return;
    next.focus();
    if (caret && caret.start !== null && caret.end !== null) next.setSelectionRange(caret.start, caret.end);
  };
  const run = async (req) => {
    try {
      await send(req);
      if (failure !== null) {
        failure = null;
        draw();
      }
      return true;
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
      draw();
      return false;
    }
  };
  const fire = (req) => void run(req);
  root.addEventListener("click", (e) => {
    const el = e.target?.closest("[data-action]");
    if (!el) {
      if (view.menuId !== null) {
        view.menuId = null;
        view.confirmRemoveId = null;
        draw();
      }
      return;
    }
    if (el instanceof HTMLButtonElement && el.disabled) return;
    const id = el.dataset.id ?? "";
    if (view.menuId !== null && el.dataset.action !== "menu" && !el.closest(".menu")) {
      view.menuId = null;
      view.confirmRemoveId = null;
      draw();
      return;
    }
    if (view.menuId !== null && el.dataset.action !== "menu" && el.dataset.action !== "remove") view.menuId = null;
    if (el.dataset.action !== "remove" && view.confirmRemoveId !== null) {
      view.confirmRemoveId = null;
      draw();
    }
    switch (el.dataset.action) {
      case "switch":
        fire({ type: "switch", accountId: id });
        break;
      case "reload":
        fire({ type: "switch", accountId: id, force: true });
        break;
      case "signin":
        view.menuId = null;
        fire({ type: "addAccount:start", targetAccountId: id });
        break;
      case "addIntro":
        view.screen = "addIntro";
        draw();
        break;
      case "addStart":
        view.screen = "list";
        fire({ type: "addAccount:start" });
        break;
      case "addCurrent":
        view.screen = "list";
        fire({ type: "addAccount:current" });
        break;
      case "addCancel":
        fire({ type: "addAccount:cancel" });
        break;
      case "addDismiss":
        fire({ type: "addAccount:dismiss" });
        break;
      case "mismatchAdd":
        fire({ type: "addAccount:resolveMismatch", addAsNew: true });
        break;
      case "mismatchCancel":
        fire({ type: "addAccount:resolveMismatch", addAsNew: false });
        break;
      case "settings":
        view.screen = "settings";
        draw();
        break;
      case "importAdd":
        view.screen = "list";
      case "import":
        view.importOpen = true;
        view.importTab = "upload";
        view.importText = "";
        view.exportMsg = "";
        draw();
        break;
      case "importFile": {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json";
        input.onchange = async () => takeImport(await input.files[0].text());
        input.click();
        break;
      }
      case "importTab":
        view.importTab = el.dataset.value;
        view.exportMsg = "";
        draw();
        root.querySelector("#imp-text")?.focus();
        break;
      case "importTextRun":
        if (!view.importText.trim()) {
          view.exportMsg = "Paste the exported text first";
          draw();
          break;
        }
        void takeImport(view.importText.trim());
        break;
      case "importRun":
        importAll(view.importFile, root.querySelector("#imp-pass").value).then(() => location.reload(), () => {
          view.exportMsg = "Wrong password or bad file";
          draw();
        });
        break;
      case "mcpOpen":
        view.mcpOpen = true;
        draw();
        break;
      case "promptOpen":
        view.promptOpen = true;
        draw();
        break;
      case "promptSave":
        view.prompt = root.querySelector("#prompt-text").value.trim();
        void chrome.storage.local.set({ "cas:prompt": view.prompt });
        view.promptOpen = false;
        draw();
        break;
      case "mcpSave":
        view.mcpName = root.querySelector("#mcp-name").value.trim();
        view.mcp = root.querySelector("#mcp-url").value.trim();
        void chrome.storage.local.set({ "cas:mcp": view.mcp, "cas:mcpName": view.mcpName });
        view.mcpOpen = false;
        draw();
        break;
      case "exportOpen":
        view.exportOpen = true;
        view.exportId = id || null;
        view.pass = view.pass2 = view.exportMsg = "";
        draw();
        root.querySelector("#exp-pass")?.focus();
        break;
      case "exportClose":
        closeDialogs();
        draw();
        break;
      case "exportCopy":
      case "exportRun": {
        const copy = el.dataset.action === "exportCopy";
        const pass = view.pass;
        const fail = (m) => {
          view.exportMsg = m;
          draw();
        };
        if (pass && pass.length < 8) return fail("Use a password of at least 8 characters");
        if (pass !== view.pass2) return fail("Passwords don't match");
        exportAll(pass || null, view.exportId, copy).then(() => {
          view.exportOpen = false;
          view.exportId = null;
        view.importFile = null;
        view.mcpOpen = false;
          view.pass = view.pass2 = view.exportMsg = "";
          toast(copy ? "Copied" : "Exported");
        }, () => fail("Export failed"));
        break;
      }
      case "notesToggle":
        view.notesOpen = !view.notesOpen;
        saveNotes();
        draw();
        root.querySelector("#gen-notes")?.focus();
        break;
      case "menu":
        view.menuId = view.menuId === id ? null : id;
        draw();
        break;
      case "edit":
        view.editId = id;
        view.menuId = null;
        draw();
        root.querySelector("#e-name")?.focus();
        break;
      case "editClose":
        view.editId = null;
        draw();
        break;
      case "editSave": {
        const label = root.querySelector("#e-name")?.value ?? "";
        const note = root.querySelector("#e-note")?.value ?? "";
        void run({ type: "account:update", accountId: id, patch: { label, note } }).then((ok) => {
          if (ok) {
            view.editId = null;
            draw();
          }
        });
        break;
      }
      case "back":
        view.screen = "list";
        closeDialogs();
        view.confirmRemoveId = null;
        draw();
        break;
      case "remove":
        if (view.confirmRemoveId === id) {
          view.confirmRemoveId = null;
          view.menuId = null;
          fire({ type: "account:remove", accountId: id });
        } else {
          view.confirmRemoveId = id;
          draw();
        }
        break;
      case "pref": {
        const pref = el.dataset.pref;
        fire({ type: "prefs:update", patch: { [pref]: el.dataset.value } });
        break;
      }
      case "restrict": {
        const a = state.accounts.find((x) => x.id === id);
        if (a) fire({ type: "account:update", accountId: id, patch: { hidden: !a.hidden } });
        draw();
        break;
      }
      case "preview": {
        const a = state.accounts.find((x) => x.id === id);
        if (a) fire({ type: "account:update", accountId: id, patch: { notePreview: a.notePreview === false } });
        break;
      }
      case "toggle": {
        const pref = el.dataset.pref;
        fire({ type: "prefs:update", patch: { [pref]: !state.prefs[pref] } });
        break;
      }
    }
  });
  root.addEventListener("input", (e) => {
    if (e.target?.id === "exp-pass") {
      view.pass = e.target.value;
      draw();
    }
    if (e.target?.id === "exp-pass2") view.pass2 = e.target.value;
    if (e.target?.id !== "gen-notes") return;
    view.notes = e.target.value;
    clearTimeout(notesTimer);
    notesTimer = setTimeout(saveNotes, 300);
  });
  root.addEventListener("dragover", (e) => {
    const z = e.target.closest?.(".drop");
    if (!z) return;
    e.preventDefault();
    z.classList.add("over");
  });
  root.addEventListener("dragleave", (e) => e.target.closest?.(".drop")?.classList.remove("over"));
  root.addEventListener("drop", async (e) => {
    if (!e.target.closest?.(".drop")) return;
    e.preventDefault();
    const f = e.dataTransfer?.files[0];
    if (f) await takeImport(await f.text());
  });
  doc.addEventListener("click", (e) => {
    if (e.composedPath().includes(root) || view.menuId === null) return;
    view.menuId = null;
    view.confirmRemoveId = null;
    draw();
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target?.id === "exp-pass" || e.target?.id === "exp-pass2")) {
      root.querySelector("[data-action=exportRun]")?.click();
      return;
    }
    if (e.key === "Enter" && e.target?.id === "imp-pass") {
      root.querySelector("[data-action=importRun]")?.click();
      return;
    }
    if (e.key !== "Escape") return;
    if (view.editId !== null || view.menuId !== null || view.exportOpen || view.importOpen || view.importFile || view.mcpOpen || view.promptOpen) {
      closeDialogs();
      view.editId = null;
      view.menuId = null;
      view.confirmRemoveId = null;
      draw();
    }
  });
  draw();
  return {
    update(next) {
      state = next;
      draw();
    },
    current: () => state,
    view
  };
}
