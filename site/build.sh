#!/usr/bin/env bash
# Puts the website together in _site. The demo uses the extension's own placement code and weather icons.
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-_site}
mkdir -p "$out/img/weather" "$out/fonts"
cp -r site/index.html site/style.css site/app.js site/cards.js site/demos.js site/spring.js site/fonts site/img "$out/"
cp assets/fonts/{FrostgridDisplay.ttf,Quicksand.ttf,Quicksand-OFL.txt} "$out/fonts/"
cp utils/layoutPlanner.js "$out/"
cp assets/weather/icons/wi_{cloudy,snow,clear-night}.svg "$out/img/weather/"
