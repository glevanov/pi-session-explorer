# pi-session-explorer

A local, read-only web app for browsing [pi](https://github.com/earendil-works/pi) conversations and tracking token usage and cost by model.

This needs Node.js and pnpm, because that's the way I like it.
For a solution with more features, including a standalone app, have a look at https://github.com/Dwsy/pi-session-manager

## Screenshots

<p>
  <a href="docs/screenshots/usage.jpg"><img src="docs/screenshots/usage.jpg" alt="Usage tab" width="32%"></a>
  <a href="docs/screenshots/cost-split.jpg"><img src="docs/screenshots/cost-split.jpg" alt="Cost and token split by model" width="32%"></a>
  <a href="docs/screenshots/session.jpg"><img src="docs/screenshots/session.jpg" alt="Session view" width="32%"></a>
</p>

## Quick start

```sh
# install project dependencies
pnpm install
# create launcher
pnpm install:bin
# start app
pse
```

Open [http://localhost:5199](http://localhost:5199). To use a different port, run `pse --port 5200` or set `PORT`.

## Installer
Install script builds app to a plain JS files, which can be run with `node`, and registers a bin.

The installer puts `pse` in `~/.local/bin` by default.
App files are installed under `$XDG_DATA_HOME/pi-session-explorer`, or `~/.local/share/pi-session-explorer` if `XDG_DATA_HOME` is unset.

## Configuration

### Session directory

The explorer reads `~/.pi/agent/sessions` by default.
Set `PI_CODING_AGENT_SESSION_DIR` to use a different session directory, or set `PI_CODING_AGENT_DIR` to use the `sessions` subdirectory of another pi agent directory.
If both are set, `PI_CODING_AGENT_SESSION_DIR` takes precedence.

### Model aliases

The **Usage** tab uses [built-in model aliases](src/modelAliases.ts) to group model IDs.
To add or override aliases without rebuilding, create `~/.config/pi-session-explorer/model-aliases.json` (or `$XDG_CONFIG_HOME/pi-session-explorer/model-aliases.json` if `XDG_CONFIG_HOME` is set):

```json
{
  "my-gateway-model-id": "claude-opus-4-7"
}
```

Keys are exact model IDs as recorded in sessions, without the provider.
Values are the final model IDs to group by.
Aliases apply even when **Merge providers** is off.
Restart the server after editing the file.
A missing file is ignored; an invalid or unreadable file logs a warning and leaves the built-in aliases in effect.

## License

[MIT](LICENSE). Distribute `dist/LICENSE` and `dist/THIRD-PARTY-LICENSES.md` with the built app.
