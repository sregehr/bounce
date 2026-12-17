# WAVFWD as an installed app

The installed apps are the web app from [`../mobile`](../mobile) inside a thin shell. Nothing about the studio is rewritten: recording, mixing, storage and sharing are the same code that runs at wavfwd.stefanstudio.com.

| Folder | Shell | Platforms |
| --- | --- | --- |
| `desktop/` | Electron | Windows, macOS, Linux |
| `mobile/` | Capacitor | iPhone, iPad, Android |

Both use one build of the web app, made by `npm run build:shell` in `../mobile`. It points at the live server; set `BOUNCE_SERVER_URL` to build against another (see `../mobile/scripts/build-shell.mjs`).

You need Node 24 or newer (`nvm use` at the repository root picks up Node 26), and `npm install` run once in `../mobile`.

## What a shell does

The web app finds out it is installed from `window.wavfwdShell` (`../mobile/src/shell.ts`). A shell does three things a browser tab gets from the site:

- **Sign-in.** Google and Apple sign-in open in the system browser, and come back to the app as a `bounce://auth` link through the server (`../mobile/convex/http.ts`). The shell reopens the page with the one-time code, and the app finishes as it does in a browser. No server setting changes: the server already accepts its own address as a place to come back to.
- **Saving files.** On a computer a download goes straight to the Downloads folder. On a phone the file is written to the app's Documents folder (the WAVFWD folder in Files on an iPhone), and sharing opens the system share sheet.
- **Send to Suno.** On a computer the calls to `/suno-api/...` are passed on to Suno by the shell, as `../worker.js` does for the site.

Each shell keeps its own library: the library lives in the app's storage, not the browser's, so songs made on the site do not appear in the installed app until Cloud sync or a backup brings them over.

## Desktop

```bash
cd shells/desktop
npm install
npm run dev          # build the web app and open it in a window
npm test             # start the app with a made-up microphone and check the shell's own work
npm run dist         # an installer for the computer you are on, in release/
npm run dist:all     # macOS, Windows and Linux installers, from a Mac
```

`npm run start` opens the window again without rebuilding the web app.

The same installers can be built on GitHub, each on the system it is for: run **Desktop installers** from the Actions tab, or push a tag such as `desktop-v1.0.0`. They are kept with the run for 14 days (`.github/workflows/desktop.yml`).

The installers are not signed. Before giving them to anyone else:

- **macOS** needs a Developer ID certificate and notarization, or Gatekeeper refuses to open the app. With the certificate in the keychain `electron-builder` signs by itself; notarization needs `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.
- **Windows** shows a SmartScreen warning until the installer is signed.
- **Linux** ships as an AppImage. An AppImage is not registered with the system by itself, so the `bounce://` link that ends a sign-in only reaches it once the user integrates it (AppImageLauncher, or a `.desktop` file that claims `x-scheme-handler/bounce`).

Sign-in only comes back to a packaged app: run from source, the app does not claim `bounce://` links, so it leaves the system alone.

## Phone

```bash
cd shells/mobile
npm install
npm run sync         # build the web app and copy it into both native projects
npm run ios          # open the project in Xcode
npm run android      # open the project in Android Studio
```

`ios/` and `android/` are real native projects and are kept in git. Edit them directly for anything native (permissions, link schemes, signing). `bridge.js` is the phone side of `window.wavfwdShell`.

The app identifier is `com.stefanstudio.wavfwd`. The link scheme is still `bounce`, as the server sends a sign-in back to `bounce://auth`.

Sending the iOS app to TestFlight is in [`../store/ios/TestFlight.md`](../store/ios/TestFlight.md).

`./scripts/assets.sh` remakes the icons and launch screens from the artwork in `../mobile/assets`. It rewrites `AndroidManifest.xml`; check the diff afterwards.

## What has been checked, and what has not

Checked on a Mac:

- Desktop, from source and as a packaged macOS app: `npm test` passes (the app loads, the microphone and capture worklet start, inputs are named, a download lands in Downloads, a returning sign-in link reopens the right screen).
- The Windows installer and the Linux AppImage build. Neither app has been started.
- The iOS app builds, runs in the simulator and shows the app, and iOS offers `bounce://auth` links to it.

Checked on GitHub: the Desktop installers workflow builds all three installers, each on its own system, and `npm test` passes on the macOS runner.

Not checked yet:

- A real Google or Apple sign-in from any shell.
- Recording on a real iPhone or Android phone. A web view's audio behaves like the phone's browser: expect the same latency as the site in Safari or Chrome, and check that playback is not silenced by the iPhone's ring switch.
- The Android app has not been built: it needs Android Studio and a JDK.
- Send to Suno. On a computer Suno's sign-in opens inside the window and has to accept `app://wavfwd/suno` as a return address. On a phone the app calls Suno directly, which Suno only allows from `localhost`; the app's address is `capacitor://localhost` on iOS and `https://localhost` on Android, and Suno may refuse either.
- Saving and sharing files on a phone.
