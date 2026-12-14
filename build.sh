#!/usr/bin/env bash
# Baut die eigenständige Tizen-App: dist/YouTubeWerbefrei.wgt (noch unsigniert).
# Signiert wird beim Installieren (TizenBrew Installer oder Tizen Studio).
#
# Optionen:
#   --name "Name"      Name der App in der App-Leiste (Standard: "YouTube Werbefrei")
#   --icon bild.png    eigenes App-Icon (PNG, quadratisch, ideal 512x512)
set -euo pipefail
APP_NAME="YouTube Werbefrei"
ICON=""
while [ $# -gt 0 ]; do
  case "$1" in
    --name) APP_NAME="$2"; shift 2 ;;
    --icon) ICON="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"; shift 2 ;;
    *) echo "Unbekannte Option: $1"; exit 1 ;;
  esac
done
cd "$(dirname "$0")"
ROOT="$PWD"
[ -z "$ICON" ] && ICON="$ROOT/app/icon.png"
[ -f "$ICON" ] || { echo "Icon nicht gefunden: $ICON"; exit 1; }
SVC="$ROOT/app/service"

echo "1/4 Abhängigkeiten installieren"
(cd "$SVC" && npm install --no-audit --no-fund --silent)

echo "2/4 Werbefilter einbetten"
node -e '
const fs = require("fs");
const src = fs.readFileSync(process.argv[1], "utf8");
fs.writeFileSync(process.argv[2], "module.exports = " + JSON.stringify(src) + ";\n");
' "$ROOT/userScript.js" "$SVC/src/userScript.generated.js"

echo "3/4 Hintergrunddienst bündeln (kompatibel bis Tizen 3 / Node 4)"
rm -rf "$SVC/dist" "$SVC/.build"
(cd "$SVC" && npx ncc build src/index.js -o .build --quiet)
mkdir -p "$SVC/dist"
(cd "$SVC" && npx babel .build/index.js --no-babelrc --config-file "$SVC/babel.config.json" \
  --compact false --out-file dist/index.js)
rm -rf "$SVC/.build"

echo "4/4 Paket schnüren"
mkdir -p "$ROOT/dist"
STAGE="$(mktemp -d)"
cp "$ROOT/app/index.html" "$ROOT/app/launcher.js" "$STAGE/"
cp "$ICON" "$STAGE/icon.png"
NAME="$APP_NAME" node -e '
const fs = require("fs");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
fs.writeFileSync(process.argv[2], fs.readFileSync(process.argv[1], "utf8").replace("__APP_NAME__", esc(process.env.NAME)));
' "$ROOT/app/config.xml" "$STAGE/config.xml"
mkdir -p "$STAGE/service/dist"
cp "$SVC/dist/index.js" "$STAGE/service/dist/index.js"
rm -f "$ROOT/dist/YouTubeWerbefrei.wgt"
(cd "$STAGE" && zip -qr -X "$ROOT/dist/YouTubeWerbefrei.wgt" .)
rm -rf "$STAGE"
echo "Fertig: dist/YouTubeWerbefrei.wgt  (Name: $APP_NAME)"
