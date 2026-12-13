# pi-session-explorer

Local, read-only web UI for browsing [pi](https://github.com/earendil-works/pi) sessions.

```sh
pnpm install
pnpm dev        # http://localhost:5199
```

To build a self-contained `dist/` that runs with plain Node (no `node_modules` needed at runtime):

```sh
pnpm build
node dist/server.mjs        # http://localhost:5199 (override with --port or PORT)
```

To build and install it as a local `pse` command (`~/.local/bin/pse`, assets in `~/.local/share/pi-session-explorer`):

```sh
pnpm install:bin
pse                         # http://localhost:5199 (override with --port or PORT)
```

Formatted Markdown requires Chrome 146+ or Firefox 148+. Browsers without `Element.setHTML()` display Markdown as plain text.

- Reads `~/.pi/agent/sessions` (honours `PI_CODING_AGENT_SESSION_DIR` / `PI_CODING_AGENT_DIR`).
- Shows only the active branch of each session; thinking blocks are hidden.
- `↑`/`↓` or `j`/`k` move between sessions.
- The **Usage** tab shows cost and token stats per period and model. Sessions are counted by creation date; forks count only their own messages, and subagent cost reported by the parent is used only when the subagent's session file is missing.

### Model aliases

The Usage dashboard includes common aliases in `src/modelAliases.ts`. To add or override aliases without rebuilding, create `~/.config/pi-session-explorer/model-aliases.json` (or `$XDG_CONFIG_HOME/pi-session-explorer/model-aliases.json` if set):

```json
{
  "my-gateway-model-id": "claude-opus-4-7"
}
```

Keys are exact model IDs as recorded in sessions, without the provider; values are the final model IDs to group by. Aliases apply even when **Merge providers** is off. Restart the server after editing the file. A missing file is ignored; an invalid or unreadable file logs a warning and leaves the built-in aliases in effect.

## License

[MIT](LICENSE). Distribute `dist/LICENSE` and `dist/THIRD-PARTY-LICENSES.md` with the built app.
