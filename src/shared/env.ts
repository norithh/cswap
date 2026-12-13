export var CLAUDE_ORIGIN = "https://claude.ai";
var parsed = new URL(CLAUDE_ORIGIN);
export var CLAUDE_HOST = parsed.hostname;
export var CLAUDE_TAB_PATTERN = `${parsed.protocol}//${parsed.hostname}/*`;
