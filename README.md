# pi-session-explorer

Local, read-only web UI for browsing [pi](https://github.com/earendil-works/pi) sessions.

```sh
pnpm install
pnpm dev        # http://localhost:5199
```

Formatted Markdown requires Chrome 146+ or Firefox 148+. Browsers without `Element.setHTML()` display Markdown as plain text.

- Reads `~/.pi/agent/sessions` (honours `PI_CODING_AGENT_SESSION_DIR` / `PI_CODING_AGENT_DIR`).
- Shows only the active branch of each session; thinking blocks are hidden.
- `↑`/`↓` or `j`/`k` move between sessions.
