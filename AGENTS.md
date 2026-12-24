This is an Expo app (SDK 58, Expo Router) for iPhone, which also runs on Apple silicon Macs as an
iPad app ("Designed for iPad"). The web build is only a preview of the screens.

## Expo has changed: don't trust your training data

Before writing code that touches an Expo or React Native API, read the major version of `expo` in
package.json and check the versioned docs (https://docs.expo.dev/versions/v58.0.0/) or the package's
`.d.ts` in node_modules. The same goes for ExpoModulesCore's Swift API (`node_modules/expo-modules-core/ios`).
Nothing here compiles Swift, so when a detail of AVAudioEngine, Speech or ExpoModulesCore can't be
confirmed from the headers or Apple's docs, say so in a comment at the call site and in the PR as an
open risk, rather than guessing quietly.

- `npx expo install <package>` to add a dependency (it picks the SDK-compatible version).
- Navigation is Expo Router: `src/app/` holds routes only, each a thin wrapper around a screen in
  `src/ui/screens/`.
- `ios/` and `android/` are generated (Continuous Native Generation): configure in app.json.
- `modules/song-audio`, `modules/song-files`, `modules/key-commands`, `modules/hover` and `modules/file-drop` are local Expo modules (Swift)
  that autolinking picks up. A change to them, or a new library with native code, needs a new device build; say so in the PR.
- Builds run locally (`npm run ios:device`, `npm run build:ios` is `eas build --local`), never on
  Expo's servers.
