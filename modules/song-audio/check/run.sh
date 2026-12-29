#!/bin/bash
# Builds main.swift with the app's own Audio Units, the fitted-version renderer, the album joiner, the live synth, an instrument's render, the drum hits, MIDI input, a plugin's saved settings, the clip and segment players, the clicks, the live monitor, a refused microphone tap and taking the song out of a recording and runs it (macOS only). See main.swift.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ios="$here/../ios"
out="$(mktemp -d)"
xcrun clang -O -fobjc-arc -c "$ios/Raised.m" -o "$out/Raised.o"
xcrun swiftc -O -o "$out/own-units" -import-objc-header "$ios/Raised.h" "$out/Raised.o" \
  "$ios/DeEsser.swift" "$ios/Width.swift" "$ios/Saturation.swift" "$ios/Amp.swift" "$ios/Bitcrusher.swift" "$ios/TransientShaper.swift" "$ios/AutoWah.swift" "$ios/Modulation.swift" "$ios/TrackLevel.swift" "$ios/BlendedEffect.swift" "$ios/Stretch.swift" "$ios/Join.swift" "$ios/PluginClock.swift" "$ios/PluginSettings.swift" "$ios/Instrument.swift" "$ios/Struck.swift" "$ios/Sweep.swift" "$ios/Synth.swift" "$ios/Hits.swift" "$ios/LiveWiring.swift" "$ios/ClipPlayer.swift" "$ios/SegmentPlayer.swift" "$ios/Clicks.swift" "$ios/LiveMonitor.swift" "$ios/MidiInput.swift" "$ios/InputTap.swift" \
  "$ios/SongRemoval.swift" "$ios/SongRemovalFile.swift" \
  "$here/PluginSettingsCheck.swift" "$here/NewClipCheck.swift" "$here/SongRemovalCheck.swift" "$here/SongRemovalFileCheck.swift" "$here/InputTapCheck.swift" "$here/main.swift"
"$out/own-units"
