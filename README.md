# WAVFWD

WAVFWD is a pocket recording studio that runs in the browser. Capture a beat straight from a sampler or audio interface, record vocals over it, mix and master it, and share a finished release.

**Live app:** [wavfwd.stefanstudio.com](https://wavfwd.stefanstudio.com)

<img src="mobile/assets/wavfwd/mpc-sample-print.jpg" alt="WAVFWD gear print of a sampler" width="360">

The app is built with Expo, and the production audio path runs on the web. The installed apps for Windows, macOS, Linux, iPhone and Android are that same web app inside a thin shell (see [shells/README.md](shells/README.md)). The Expo phone build still uses stand-ins for audio, storage and sharing.

## What it does

- **Capture a beat from gear.** Pick an audio input by name, check stereo levels, and choose a channel pair on multichannel interfaces. Recording can start on the first sound, start immediately, or keep a rolling history of the last minute.
- **Import instead.** Drop in an audio file as the backing track, or start with voice alone.
- **Record vocals.** Sing over the full track with a count-in, lyrics beside the recorder, optional auto-scroll, multiple takes, and section replacement with crossfades.
- **Stack and comp takes.** Pick a lead, add doubles, hooks and ad-libs with level and pan, or swap individual bars between takes.
- **Mix and master.** Vocal, beat and master chains with presets, undo and redo. Compare renders the current sound against three alternative master styles.
- **Finish a release.** Add a title, credits and a cover made from a photo, a drawn scene, or an AI scene from a description.
- **Share it.** Download WAV files or stems, send a listening link where people can leave timed notes, or render a snippet video with timed lyrics.
- **Explore with Suno.** Optionally send a mastered WAV and title to Suno after a preview.
- **Keep it safe.** Everything is saved in the browser first. Backup, opt-in sync between devices, version history and a 30-day recently deleted list are layered on top. A failed save holds the audio for retry or WAV export.

The full product workflow, screen by screen, is in [docs/WAVFWD.md](docs/WAVFWD.md).

## How it is built

```mermaid
flowchart LR
  B[Browser] -->|static app| W[Cloudflare Worker]
  B -->|accounts, backup, sync, AI covers| C[Convex server]
  W -->|/s/ listening links| C
  W -->|/suno-api/ calls| S[Suno]
  C -->|AI cover images| O[OpenRouter]
```

| Part | Technology |
| --- | --- |
| App | Expo with Expo Router, React Native and React Native Web, TypeScript |
| Audio | Web Audio with an AudioWorklet for capture, and platform-free DSP in TypeScript |
| Server | Convex, with Convex Auth for Google and Apple sign-in |
| Hosting | A Cloudflare Worker serving the built web app as static assets |
| AI covers | An OpenRouter image model, called from the Convex server |

The Worker ([worker.js](worker.js)) serves the built app and forwards two kinds of path. Listening links at `/s/<code>` go to the Convex server, and Send to Suno calls at `/suno-api/...` go to Suno, which only accepts browser calls from localhost.

## Repository layout

| Path | What is in it |
| --- | --- |
| `mobile/` | The WAVFWD app. This is the implementation. |
| `mobile/src/app` | One file per screen |
| `mobile/src/ui` | The design system: colours, type, buttons, sliders, waveforms |
| `mobile/src/dsp` | Audio maths with no platform code: analysis, effects, mixing, mastering, WAV |
| `mobile/src/engine` | Audio in and out. `engine.web.ts` is the browser engine; `engine.ts` is the phone stand-in |
| `mobile/src/data` | The library, takes, rendering, export, backup and sync |
| `mobile/src/cover` | Cover art: photo cutouts, drawn scenes and AI scenes |
| `mobile/src/auth` | The server connection, sign-in and the account panel |
| `mobile/src/snippet` | Snippet video recording |
| `mobile/convex` | The server: sign-in, users, AI covers, backup, sync, listening links and the schema |
| `mobile/modules/wavfwd-audio` | A native iOS audio module from an early spike, not yet used by the app |
| `mobile/test` | Unit tests and headless-browser journeys |
| `shells/desktop` | The Windows, macOS and Linux app: the web app in an Electron window |
| `shells/mobile` | The iPhone and Android app: the web app in a Capacitor shell, with its native projects |
| `worker.js`, `wrangler.jsonc` | The Cloudflare Worker in front of the site |
| `docs/` | The product workflow, the roadmap plan and the gear illustration prompts |
| `src/`, `index.html`, `vite.config.ts` | The original Vite prototype, kept separate from the app |

Files ending `.web.ts` are used in the browser. The file of the same name without `.web` is what a phone build gets.

## Getting started

You need Node 22.13 or newer. The repository pins Node 26 in `.nvmrc`, so `nvm use` picks it up.

```bash
cd mobile
npm install
npx convex dev        # the server; leave it running in its own terminal
npm run web           # the app, at http://localhost:8081
```

`npx convex dev` runs a local server without an account when you are not logged in to Convex. The app also works without the server: everything is saved in the browser, and backup waits.

Use Chrome or Safari. Recording needs a microphone, and capturing a beat needs an audio input such as a sampler over USB.

### On a phone, in the browser

Phones only allow the microphone on secure pages, so serve a build over HTTPS:

```bash
cd mobile
npm run build:web
npm run serve:phone   # prints the address to open on the phone, on the same Wi-Fi
```

The certificate is self-signed, so the phone shows a warning once.

### Accounts and AI covers

Sign-in and AI cover art run on the Convex server and need environment variables set there. The server will not deploy until all six sign-in variables exist, so a provider you have not set up gets the value `unset` and the app hides its button. The variables, redirect addresses and AI limits are listed in [mobile/README.md](mobile/README.md#accounts-and-ai-covers).

## Testing

Run these from `mobile/`:

```bash
npm run typecheck
npm run lint
npm test              # audio maths, library, backup, mix, sync and UI logic
npm run test:server   # backup limits on the local server; needs `npx convex dev` running
npm run e2e           # drives the app in headless Chrome with a fake microphone
```

`npm run e2e` expects the app at `http://localhost:8081` and Google Chrome installed. Set `BASE` to test a build instead. The named browser journeys that cover the current navigation are listed in [docs/WAVFWD.md](docs/WAVFWD.md#validation-and-release-boundaries).

## Deploying

```bash
npm install           # at the repository root, for Wrangler
npm run deploy
```

`npm run deploy` publishes the Convex server, builds the web app against it, and deploys the `wavfwd` Worker to [wavfwd.stefanstudio.com](https://wavfwd.stefanstudio.com). It needs:

- Wrangler authenticated with Cloudflare.
- The production Convex deploy key as `CONVEX_DEPLOY_KEY` in `.deploy-key.local` at the repository root. This file is ignored by git. Keep it out of `mobile/`, where the Expo dev server reads any `.env` file.

`npm run deploy:site-only` ships the site with no server behind it.

## The Bounce name

WAVFWD started life as Bounce, and the repository was called `bounce`. The code, the build variables (`WAVFWD_SERVER_URL`, `WAVFWD_LINKS_ORIGIN`, `WAVFWD_PHONE`) and the installed apps now all say WAVFWD. A few names still say Bounce, each for a reason:

| Name | Where | Why it stays |
| --- | --- | --- |
| `/auth/return`, which answers with a `bounce://auth` link | `mobile/convex/http.ts` | TestFlight 1.0 builds 1 and 2 only answer to the old link. Newer builds ask for `/auth/app` and get `wavfwd://auth`. Remove the old address once those builds are out of use. |
| Browser storage: the `bounce` database, and the `bounce.suno` keys | `mobile/src/data/db.web.ts`, `mobile/src/data/suno.ts` | These hold each person's library on their own device. A new name would leave existing songs behind. |
| The `Bounce` brand on listening pages | `mobile/convex/http.ts` | The server also serves the original Bounce site. |
| The Vite prototype's title and home screen | `index.html`, `src/screens/Home.tsx` | The prototype is the original Bounce design. |
| The Convex project name `bounce` | Convex dashboard | Renaming it is a dashboard setting, and has no effect on the app. |

The original Bounce site is a separate Worker that shares the same Convex backend. Local songs and browser sessions are specific to each origin.

## Not built yet

- The native phone engine. Audio, storage, cover compositing and snippet video are stand-ins outside the browser.
- Paying for AI covers. The free allowance is enforced on the server; the purchase that lifts it is not built.
- Sign-in on a phone build is written but has not been run on a device.
- Tuning vocals to the key, removing beat bleed from the mic and transcribing takes.
- M4A export. Browsers cannot encode it reliably, so exports are WAV.

## More documentation

- [shells/README.md](shells/README.md): building, testing and signing the installed apps.
- [docs/WAVFWD.md](docs/WAVFWD.md): the studio workflow, recording rules, screen states and validation.
- [mobile/README.md](mobile/README.md): running, configuring and testing the app in more detail.
- [docs/reach-plan.md](docs/reach-plan.md): the plan for each roadmap item.
- [docs/WAVFWD-gear-art.md](docs/WAVFWD-gear-art.md): the gear prints and the prompts that made them.

## License

No license file is included. All rights are reserved by the author.
