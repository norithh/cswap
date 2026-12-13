let cached: string | undefined;

export async function orgId() {
  const c = document.cookie.match(/(?:^|; )lastActiveOrg=([^;]+)/)?.[1];
  if (c) return (cached = c);
  if (cached) return cached;
  const res = await fetch("/api/organizations");
  if (!res.ok) throw new Error(`Failed (${res.status})`);
  const id = (await res.json())[0]?.uuid;
  if (!id) throw new Error("No organization");
  return (cached = id);
}
