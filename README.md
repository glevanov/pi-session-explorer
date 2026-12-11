# pi-session-explorer

Local, read-only web UI for browsing [pi](https://github.com/earendil-works/pi) sessions.

```sh
pnpm install
pnpm dev        # http://localhost:5199
```

Formatted Markdown requires Chrome 146+ or Firefox 148+. Browsers without `Element.setHTML()` display Markdown as plain text.

- Reads `~/.pi/agent/sessions` (honours `PI_CODING_AGENT_SESSION_DIR` / `PI_CODING_AGENT_DIR`).
- Folders → sessions → conversation (active branch only; thinking hidden, tool calls collapsed by default).
- Per-session cost, models, tokens, duration; subagent runs linked to their parent session.
- The API is a Vite middleware (`server/`), so there is no separate backend process.
- `↑`/`↓` or `j`/`k` move between sessions.
