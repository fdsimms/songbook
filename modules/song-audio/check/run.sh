#!/bin/bash
# Builds main.swift with the app's own Audio Units and the fitted-version renderer and runs it (macOS only). See main.swift.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ios="$here/../ios"
out="$(mktemp -d)"
xcrun swiftc -O -o "$out/own-units" \
  "$ios/DeEsser.swift" "$ios/Width.swift" "$ios/Saturation.swift" "$ios/Modulation.swift" "$ios/Stretch.swift" \
  "$here/main.swift"
"$out/own-units"
