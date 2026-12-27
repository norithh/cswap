export const cachedIcon = (domain) => `/_favicon/?pageUrl=${encodeURIComponent(`https://${domain}/`)}&size=64`;

const bytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer()).join();
const loads = (src) => new Promise((done) => Object.assign(new Image(), { onload: () => done(true), onerror: () => done(false), src }));

export async function findIcon(domain) {
  const cached = cachedIcon(domain);
  if ((await bytes(cached)) !== (await bytes(cachedIcon("none.invalid")))) return cached;
  const live = `https://${domain}/favicon.ico`;
  return (await loads(live)) ? live : cached;
}
