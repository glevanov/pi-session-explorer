#!/usr/bin/env sh
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
BIN_NAME="${BIN_NAME:-pse}"
BIN_DIR="${BIN_DIR:-$HOME/.local/bin}"
DATA_DIR="${DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/pi-session-explorer}"

cd "$ROOT_DIR"
pnpm build

mkdir -p "$BIN_DIR" "$(dirname "$DATA_DIR")"
rm -rf "$DATA_DIR"
cp -R "$ROOT_DIR/dist" "$DATA_DIR"

cat > "$BIN_DIR/$BIN_NAME" <<EOF
#!/usr/bin/env sh
exec node "$DATA_DIR/server.mjs" "\$@"
EOF
chmod +x "$BIN_DIR/$BIN_NAME"

echo "Installed $BIN_NAME -> $BIN_DIR/$BIN_NAME (files in $DATA_DIR)"
