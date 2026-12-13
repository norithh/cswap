export async function sendToBackground(req) {
  const reply = await chrome.runtime.sendMessage(req);
  if (!reply) throw new Error("No reply from the extension background");
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}
