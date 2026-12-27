const MAIL = /[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i;

function decodes(value) {
  let text = value;
  try {
    text = decodeURIComponent(value);
  } catch {}
  return [text, ...text.split(/[.|:]/).map((part) => {
    try {
      return atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    } catch {
      return "";
    }
  })];
}
export const findEmail = (cookies) => cookies.flatMap((c) => decodes(c.value)).map((t) => t.match(MAIL)?.[0]).find(Boolean);
