
export function levelOf(percent) {
  if (percent >= 90) return "crit";
  if (percent >= 70) return "warn";
  return "ok";
}
export function formatAge(ms) {
  const min = Math.floor(ms / 6e4);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
export var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var pad = (n) => String(n).padStart(2, "0");
export function formatReset(resetsAt, now) {
  if (!resetsAt) return "";
  const t = Date.parse(resetsAt);
  if (Number.isNaN(t) || t <= now) return "";
  const diff = t - now;
  if (diff < 24 * 36e5) {
    const total = Math.max(1, Math.round(diff / 6e4));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;
  }
  const d = new Date(t);
  return `${DAYS[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function resetTitle(limits, now) {
  return limits.map((l) => ({ l, when: formatReset(l.resetsAt, now) })).filter((x) => x.when).map((x) => `${x.l.label} resets ${x.when}`).join(" \xB7 ");
}
