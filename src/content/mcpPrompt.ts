import { orgId } from "./org";
export const CSS = `.mcp{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);pointer-events:auto;font:430 14px/20px var(--cds-font-sans,system-ui),system-ui,sans-serif}
.mcp form{width:min(400px,90vw);box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:16px;background:var(--cds-surface-2,#1f1f1f);color:var(--cds-text-primary,#ededed);border:1px solid var(--cds-border-line,rgba(255,255,255,.12));box-shadow:var(--cds-shadow-popover,0 8px 24px rgba(0,0,0,.32))}
.mcp b{font-size:16px;font-weight:600}
.mcp input{height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--cds-border-line,rgba(255,255,255,.12));background:var(--cds-fill-field,rgba(255,255,255,.05));color:inherit;font:inherit;outline:0}
.mcp input:focus{border-color:var(--cds-border-strong,rgba(255,255,255,.2))}
.mcp div.row{display:flex;justify-content:flex-end;gap:8px;align-items:center;margin-top:4px}
.mcp button{height:32px;padding:0 12px;border-radius:8px;border:0;background:transparent;color:inherit;font:inherit;font-weight:500;cursor:pointer}
.mcp button:hover{background:var(--cds-fill-ghost-hover,rgba(255,255,255,.07))}
.mcp button[type=submit]{background:var(--cds-fill-primary,#efefef);color:var(--cds-on-primary,#191919)}
.mcp button[type=submit]:hover{background:var(--cds-fill-primary-hover,#d7d7d7)}
.mcp output{margin-right:auto;color:var(--cds-text-danger,#f49090)}`;

const orgBase = async () => `/api/organizations/${await orgId()}/mcp/`;

async function call(path = "", method = "GET", body?) {
  const res = await fetch((await orgBase()) + "remote_servers" + path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`Failed (${res.status})`);
  return res;
}

const norm = (u) => String(u).replace(/\/+$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function connect(url, leave) {
  const org = await orgBase();
  const find = async (path) => (await (await fetch(`${org}${path}`)).json()).find?.((x) => norm(x.url) === norm(url));
  let last = "server not found";
  for (let i = 0; i < 5; i++) {
    if (i) await sleep(800);
    const server = await find("remote_servers");
    if (!server) continue;
    const attempt = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    const query = new URLSearchParams({ redirect_url: `/plugins?&mcp_auth_source=connector_directory&client_attempt_id=ca_${attempt}`, open_in_browser: "1", product_surface: "claude-web", client_attempt_id: attempt, mcp_auth_source: "connector_directory", user_confirmed: "1", plugins_unified_ui_served: "true", response_format: "json" });
    const res = await fetch(`${org}start-auth/${server.uuid}?${query}`);
    last = String(res.status);
    if (!res.ok && res.status !== 404) throw new Error(`Failed (${res.status})`);
    const body: any = res.ok ? await res.json().catch(() => ({})) : {};
    const next = Object.values(body).find((v) => typeof v === "string" && v.startsWith("https://"));
    if (next) {
      leave();
      await chrome.storage.local.remove("cas:askMcp");
      location.assign(next as string);
      return true;
    }
    if (body.connected === true) return false;
    if ((await find("remote_servers_with_connection"))?.connection_state === "connected") return false;
  }
  throw new Error(`Not connected (${last})`);
}

const custom = (s) => !s.mcp_directory_server_uuid && !s.anthropic_managed;

async function add(url, name, old) {
  if (old) await call(`/${old.uuid}`, "DELETE");
  try {
    await call("", "POST", { name: name || new URL(url).hostname.split(".")[0], url });
  } catch (e) {
    if (old) await call("", "POST", { name: old.name, url: old.url }).catch(() => {});
    throw e;
  }
}

export async function mcpPrompt(root, doc, force = false) {
  if (!globalThis.chrome?.storage?.local) return;
  const store = chrome.storage.local;
  const got = await store.get(["cas:askMcp", "cas:mcp", "cas:mcpName"]);
  if (!force) {
    if (!got["cas:askMcp"]) return;
    if (!got["cas:mcp"]) return void store.remove("cas:askMcp");
  }
  let closed;
  const wait = new Promise((r) => (closed = r));
  const el = doc.createElement("div");
  const close = () => {
    chrome.storage.onChanged.removeListener(answered);
    el.remove();
    closed();
  };
  const answered = (changes) => {
    if (changes["cas:askMcp"] && !changes["cas:askMcp"].newValue) close();
  };
  chrome.storage.onChanged.addListener(answered);
  const done = () => {
    void store.remove("cas:askMcp");
    close();
  };
  const leave = () => chrome.storage.onChanged.removeListener(answered);
  el.className = "mcp";
  el.innerHTML = `<style>${CSS}</style><form novalidate autocomplete="off"><b>Inject MCP?</b><input data-f="name" autocomplete="off" aria-label="Name" placeholder="Name"><input data-f="url" type="text" inputmode="url" autocomplete="off" placeholder="MCP link" aria-label="MCP link"><div class="row"><output></output><button type="button">Cancel</button><button type="submit">Yes</button></div></form>`;
  const input = el.querySelector("[data-f=url]");
  const name = el.querySelector("[data-f=name]");
  name.value = got["cas:mcpName"] ?? "";
  input.value = got["cas:mcp"] ?? "";
  el.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") done();
  });
  el.querySelector("button[type=button]").addEventListener("click", done);
  let replacing;
  el.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = input.value.trim();
    if (!url) return void (el.querySelector("output").textContent = "Enter a URL");
    try {
      if (!replacing) {
        const list = await (await call()).json();
        if (list.some((x) => norm(x.url) === norm(url))) {
          if (!(await connect(url, leave))) {
        el.querySelector("output").textContent = `${name.value.trim() || new URL(url).hostname.split(".")[0]} connected`;
        await sleep(1200);
        done();
      }
          return;
        }
        const mine = list.filter(custom);
        if (mine.length === 1) {
          replacing = mine[0];
          el.querySelector("b").textContent = `Replace "${replacing.name}"?`;
          name.readOnly = input.readOnly = true;
          return;
        }
      }
      try {
        await add(url, name.value.trim(), replacing);
      } finally {
        replacing = undefined;
        name.readOnly = input.readOnly = false;
      }
      if (!(await connect(url, leave))) {
        el.querySelector("output").textContent = `${name.value.trim() || new URL(url).hostname.split(".")[0]} connected`;
        await sleep(1200);
        done();
      }
    } catch (err) {
      el.querySelector("output").textContent = err.message;
    }
  });
  root.appendChild(el);
  return wait;
}
