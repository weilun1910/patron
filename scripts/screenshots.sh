#!/bin/zsh
# Takes the README screenshots from the running app (npm run dev) with headless Chrome.
# It uses its own throwaway Chrome profile, so it never touches your open windows.
#
#   scripts/screenshots.sh name=/path [name=/path ...]
#   scripts/screenshots.sh shortlist=/startup/su_x/roles/role_y ocs=/ocs
#
# Each shot lands in docs/screenshots/<name>.png at 1440 wide, 2x. Set HEIGHT to change how much of the page is kept,
# and WAIT (milliseconds, default 9000) for how long the page runs before the picture is taken.
set -e
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
BASE="${BASE:-http://localhost:3000}"
HEIGHT="${HEIGHT:-900}"
WAIT="${WAIT:-9000}"
PROFILE="$(mktemp -d)"
mkdir -p docs/screenshots
for pair in "$@"; do
  name="${pair%%=*}"
  route="${pair#*=}"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$PROFILE" \
    --window-size=1440,"$HEIGHT" --force-device-scale-factor=2 --virtual-time-budget="$WAIT" \
    --screenshot="docs/screenshots/$name.png" "$BASE$route" >/dev/null 2>&1
  echo "docs/screenshots/$name.png"
done
rm -rf "$PROFILE"
