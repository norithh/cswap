import { CSS } from "./mcpPrompt";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function insert(doc, text) {
  for (let i = 0; i < 20; i++) {
    const box = doc.querySelector('div[contenteditable="true"]');
    if (box) {
      box.focus();
      doc.execCommand("insertText", false, text);
      return;
    }
    await wait(250);
  }
}

export async function promptAsk(root, doc) {
  if (!globalThis.chrome?.storage?.local) return false;
  const text = (await chrome.storage.local.get("cas:prompt"))["cas:prompt"];
  if (!text) return false;
  const el = doc.createElement("div");
  el.className = "pa";
  el.innerHTML = `<style>${CSS.replaceAll(".mcp", ".pa")}.pa .pv{max-height:30vh;overflow:auto;white-space:pre-wrap;padding:8px 12px;border-radius:8px;background:var(--cds-fill-field,rgba(255,255,255,.05));color:var(--cds-text-secondary,#aaa)}</style><form><b>Add prompt?</b><div class="pv"></div><div class="row"><button type="button">Skip</button><button type="submit">Add</button></div></form>`;
  el.querySelector(".pv").textContent = text;
  const done = (add) => {
    doc.removeEventListener("keydown", key, true);
    el.remove();
    if (add) void insert(doc, text);
  };
  const key = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== "enter" && k !== "q" && k !== "escape") return;
    e.preventDefault();
    e.stopPropagation();
    done(k === "enter");
  };
  doc.addEventListener("keydown", key, true);
  el.querySelector("button[type=button]").addEventListener("click", () => done(false));
  el.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    done(true);
  });
  root.appendChild(el);
  return true;
}
