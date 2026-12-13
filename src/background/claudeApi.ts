import { CLAUDE_HOST, CLAUDE_ORIGIN } from '../shared/env';

export var SESSION_COOKIE = "sessionKey";
export var ORG_COOKIE = "lastActiveOrg";
var IDENTITY_PATH = "/api/bootstrap";
var LOGIN_PATH = "/login";
export var PRESERVED_COOKIES = new Set(["__cf_bm", "cf_clearance", "_cfuvid"]);
var defaultFetch = (input, init) => fetch(input, init);
export var AuthError = class extends Error {
  constructor(status) {
    super(`claude.ai answered ${status}`);
    this.status = status;
    this.name = "AuthError";
  }
  status;
};
var NetworkError = class extends Error {
  constructor(message2) {
    super(message2);
    this.name = "NetworkError";
  }
};
var str = (v) => typeof v === "string" && v.length > 0 ? v : void 0;
var strs = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
function planLabel(org) {
  const tier = org.rateLimitTier ?? "";
  const caps = org.capabilities ?? [];
  if (tier.includes("max_20x")) return "Max 20x";
  if (tier.includes("max_5x")) return "Max 5x";
  if (caps.includes("claude_max")) return "Max";
  if (caps.includes("raven")) return "Team";
  if (caps.includes("enterprise")) return "Enterprise";
  if (caps.includes("claude_pro")) return "Pro";
  return "Free";
}
function parseIdentity(json, preferredOrgUuid) {
  const account = json?.account;
  const uuid = str(account?.uuid);
  const email = str(account?.email_address);
  if (!uuid || !email) throw new Error("Unexpected identity response: missing account uuid or email");
  const memberships = Array.isArray(account?.memberships) ? account.memberships : [];
  const orgs = memberships.map((m) => m.organization).filter((o) => !!o && typeof o.uuid === "string");
  const chatOrgs = orgs.filter((o) => strs(o.capabilities).includes("chat"));
  const pool = chatOrgs.length > 0 ? chatOrgs : orgs;
  const org = pool.find((o) => o.uuid === preferredOrgUuid) ?? pool[0];
  return {
    accountUuid: uuid,
    email,
    name: str(account?.full_name) ?? str(account?.display_name) ?? email,
    orgUuid: str(org?.uuid) ?? "",
    orgName: str(org?.name) ?? "",
    plan: planLabel({ capabilities: strs(org?.capabilities), rateLimitTier: str(org?.rate_limit_tier) ?? null })
  };
}
async function getJson(fetchImpl, path) {
  let res;
  try {
    res = await fetchImpl(`${CLAUDE_ORIGIN}${path}`, {
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json" }
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 401 || res.status === 403) throw new AuthError(res.status);
  if (!res.ok) throw new NetworkError(`claude.ai answered ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new NetworkError("claude.ai answered with a non-JSON body");
  }
}
export async function whoAmI(opts: any = {}) {
  const json = await getJson(opts.fetchImpl ?? defaultFetch, IDENTITY_PATH);
  if (json?.account === null) throw new AuthError(401);
  return parseIdentity(json, opts.preferredOrgUuid);
}
var usagePath = (orgUuid) => `/api/organizations/${encodeURIComponent(orgUuid)}/usage`;
export async function fetchUsageJson(orgUuid, fetchImpl = defaultFetch) {
  return getJson(fetchImpl, usagePath(orgUuid));
}
export var loginUrl = () => `${CLAUDE_ORIGIN}${LOGIN_PATH}`;
export function hostMatchesClaude(cookieDomain) {
  const d = cookieDomain.replace(/^\./, "");
  return d === CLAUDE_HOST || CLAUDE_HOST.endsWith(`.${d}`);
}
