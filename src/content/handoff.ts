import { insert } from "./promptAsk";

const KEY = "cas:handoff";

export async function handoff(doc) {
  const store = globalThis.chrome?.storage?.local;
  const got: any = (await store?.get(KEY))?.[KEY];
  if (!got) return;
  if (Date.now() - got.at > 12e4) return void store.remove(KEY);
  if (location.pathname !== "/new") return void location.assign("/new");
  await store.remove(KEY);
  await insert(doc, `${got.text}\n\ncheck connector`);
}
