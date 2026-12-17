# WAVFWD on TestFlight

WAVFWD for iPhone and iPad is the Capacitor app in `shells/mobile`. It goes to TestFlight the way The Sharp Show does: an archive from `ios/App/App.xcodeproj`, uploaded with [AppStoreUpload.plist](AppStoreUpload.plist) by the Apple account signed in to Xcode.

| | |
| --- | --- |
| Bundle ID | `com.stefanstudio.wavfwd` |
| Team | Stefan Regehr (`QD525UKLKX`), automatic signing |
| Scheme | `App`, generic iOS device |
| Devices | iPhone and iPad, iOS 16 or later |
| Sign-in link | `wavfwd://auth` from build 4 on. Builds 1 to 3 use `bounce://auth`, which the server still answers. |

The Mac is not part of this record yet. The Electron desktop app uses the same bundle ID, so decide which of the two is the Mac App Store app before adding the platform.

## Before the first upload

The app record was created on 16 December 2026 in [App Store Connect](https://appstoreconnect.apple.com/apps): platform iOS, name WAVFWD, primary language English (Canada), bundle ID `com.stefanstudio.wavfwd`, SKU `com.stefanstudio.wavfwd`, full access. Without a record the upload stops with "App record with bundle identifier ... not found".

## Prepare a build

Use an unused build number for each upload. Run from the repository root with Node 26, Xcode, and the developer account signed in to Xcode.

```sh
set -e
: "${BUILD_NUMBER:?Set BUILD_NUMBER to the next iOS build}"
npm --prefix shells/mobile run sync
archive="$HOME/Library/Developer/Xcode/Archives/$(date +%F)/WAVFWD $(date +%F-%H%M%S).xcarchive"
xcodebuild -project shells/mobile/ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$BUILD_NUMBER" archive
```

`npm run sync` builds the web app against the live server and copies it into the project.

## Upload

```sh
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist store/ios/AppStoreUpload.plist \
  -exportPath /tmp/wavfwd-upload -allowProvisioningUpdates
```

The build is eligible for the App Store as well as TestFlight, and uploads with symbols. Uploading submits nothing for review. The internal group "Stefan – Internal" (App Store Connect → WAVFWD → TestFlight) has automatic distribution on, so each build reaches its testers once Apple has processed it, with nothing to add by hand.

The app declares that it uses no non-exempt encryption (`ITSAppUsesNonExemptEncryption` is false in `Info.plist`): it only makes HTTPS calls and uses the system's own hashing. Review that if an SDK is added.

## What to test on the first build

- Sign in with Apple and with Google, and come back to the app signed in.
- Record a beat from an interface and a vocal over it. Listen for latency and for the count-in.
- Play back with the ring switch on silent.
- Export a song, save it and share it; find the saved file in Files → On My iPhone → WAVFWD.
- Close the app and reopen it: the library is still there.
- Rotate an iPad, and check the top of the screen against the status bar and the camera cut-out.

## Upload history

| Date | Version | Build | Result |
| --- | --- | --- | --- |
| 16 December 2026 | 1.0 | 1 | Uploaded after the app record was created. In the new "Stefan – Internal" group, with Stefan invited as its tester. |
| 17 December 2026 | 1.0 | 2 | Uploaded. Adds the iPhone tab bar, the fix for the header under the status bar, the bundled demo song, and tap, drag and edge grips on waveforms. |
| 17 December 2026 | 1.0 | 3 | Uploaded. Session, Record and Mix use the Library's start buttons when empty. |
| 17 December 2026 | 1.0 | 4 | Uploaded. First build on the `wavfwd://auth` sign-in link. Adds snapping a selected section to bars and beats, one Save release on a phone's Mix page, and Explore with Suno; removes the Rework tab. |
