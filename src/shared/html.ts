import { ACCOUNT_COLORS } from './types';

var ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}
export function avatarHtml(label, color) {
  const n = ACCOUNT_COLORS.length;
  const bg = ACCOUNT_COLORS[(color % n + n) % n];
  const initial = (label.trim().charAt(0) || "?").toUpperCase();
  return `<span class="avatar" style="background:${bg}" aria-hidden="true">${esc(initial)}</span>`;
}
