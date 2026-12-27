# Swatcher

Switches accounts on claude.ai and other websites. Claude features depend on claude.ai's private DOM and API, which change without notice. Other websites use cookies only (`src/popup/sites.ts`).

## Commands
`npm run typecheck`, `npm run build` (dev), `npm run build:prod` (release). Output: `dist/`, load unpacked.

## When claude.ai changes
Find the broken feature, inspect the live page or network tab while signed in, and fix only that hook. Never guess a selector or endpoint. If you cannot sign in, say it is untested.

| Feature | File (`src/`) | Depends on |
|---|---|---|
| Account menu | `content/menuSection.ts` | `[data-testid="user-menu-logout"]`, `[role="menu"]`, `[role="menuitem"][aria-haspopup="menu"]`, `[data-cds="Icon"]`, `.truncate` |
| Limit detection | `content/limitWatch.ts` | English "out of free messages" banner text, `[data-testid="transcript-list"]` |
| Copy chat | `content/copyChat.ts` | `/chat/<uuid>` path, `chat_conversations/<uuid>` API, `chat_messages`, `current_leaf_message_uuid` |
| MCP prompt | `content/mcpPrompt.ts` | `mcp/remote_servers`, `remote_servers_with_connection`, `mcp/start-auth/<uuid>` |
| Saved prompt | `content/promptAsk.ts` | composer `div[contenteditable="true"]` |
| Identity, plan | `background/claudeApi.ts` | `/api/bootstrap`, capability and rate limit tier names |
| Usage | `background/usage.ts` | `/api/organizations/<org>/usage` |
| Session | `background/claudeApi.ts` | cookies `sessionKey`, `lastActiveOrg`; Cloudflare cookies are preserved; `/login` |
| After switch | `background/switcher.ts` | `https://claude.ai/new` |

Dialog colors use claude.ai's `--cds-*` variables, with fallbacks.

## Rules
- No comments in code.
- Never log or commit cookie values.

## Release
Same version in `package.json`, `package-lock.json` and `public/manifest.json`. `npm run build:prod`, zip the contents of `dist/` as `swatcher-<version>.zip`, tag `v<version>`, GitHub release titled `<version>`.
