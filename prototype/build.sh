#!/usr/bin/env bash
# Assembles the clickable prototype from the REAL extension files, so it always matches the extension.
# Usage: prototype/build.sh [output-folder]   (default: prototype/dist)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
out="${1:-$here/dist}"

rm -rf "$out"
mkdir -p "$out/src/sidepanel" "$out/src/lib" "$out/demo"

cp "$root"/src/lib/*.js "$out/src/lib/"
cp "$root"/src/sidepanel/*.js "$root"/src/sidepanel/*.css "$out/src/sidepanel/"
cp "$root"/demo/sample.js "$out/demo/"
# Never ship the real report email in the prototype.
cp "$here/config.prototype.js" "$out/src/config.js"
cp "$here/index.html" "$here/portal.js" "$here/chrome-stub.js" "$out/"

# The panel page = the real side panel HTML, with the Chrome stand-in loaded first and paths adjusted.
sed -e 's#href="sidepanel.css"#href="src/sidepanel/sidepanel.css"#' \
    -e 's#src="sidepanel.js"#src="src/sidepanel/sidepanel.js"#' \
    -e 's#</title>#</title>\n  <script src="chrome-stub.js"></script>#' \
    "$root/src/sidepanel/index.html" > "$out/panel.html"

real_email="$(cd "$root" && node -e 'import("./src/config.js").then((m) => process.stdout.write(m.REPORT_EMAIL))')"
if [ -n "$real_email" ] && grep -rqiF "$real_email" "$out"; then echo "ERROR: real report email leaked into prototype" >&2; exit 1; fi
echo "Prototype built in $out"
