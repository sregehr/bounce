# WAVFWD studio workflow

The redesign starts from the Expo app at 53a68d7. The web engine and persisted library are the reference. Keep the original database, device credentials, bundle identifier, scheme, server origins, OAuth return addresses and public link tokens. Never create replacement audio on migration. The former demo catalogue stays retired.

## Navigation

Library combines sessions and releases. Tap artwork to hear a preview, or the title to edit a session or open a release. Search includes lyric lines, titles, artists and styles. Recent sessions move into the left rail on desktop. The separate Releases player preserves the queue, full player and version tools.

Connect gear is the primary action on Welcome and in the Library. It opens the input controls so you can capture a beat from any available audio interface, then add vocals. In the empty Library, Record vocals opens the microphone controls, where Import backing track sets up a full-track take. Import file opens the file picker directly. Selecting audio opens a new session. Cancelling leaves you in the Library. Once you have sessions or releases, Connect gear and Import file stay in the Library header.

In Session, the transport stays visible. Takes, Lyrics and Mix share playback. Record opens the dedicated vocal controls. Share works directly from a session. Save release creates a separate version with an optional cover. Existing paths for the player, recorder, mixer and export sheets remain valid.

## From sampler to vocal

1. **Connect gear** opens the input check. Select the audio input by name. How to connect explains USB, line inputs and signal checks. Tap the caption to cycle through the [four prints](WAVFWD-gear-art.md). Live input animates the waves, displays and lights on the web. The lights respond to changes in bass, midrange and treble. They do not indicate MIDI notes or physical connections. Reduce Motion keeps the prints still. Switching illustrations preserves the selected input and channels. If the browser asks for microphone permission, it covers interface audio too.
2. **Check the input.** Look for the actual device name and play a few pads. The connection indicator means the device opened. The meters show what will be recorded. Select the device name to switch inputs, or scan again when just one is available.
3. **Check the channels.** Keep stereo for a stereo beat. For a single cable, pick Left or Right to send that input to both sides. With more than two channels, choose a pair to keep it fixed or use Auto. In Auto, Start on sound keeps listening across pairs until the first hit, then holds that pair through the recording. Start now keeps the current pair. Reopening the input resets routing.
4. **Start on sound** waits for the first signal, so stop the test playback and cue the beat first. **Start now** records immediately. **Listen for a moment** keeps a temporary history.
5. **Stop & review** saves the beat and opens the session for review. **Stop & add vocals** saves the beat, releases the sampler input and opens the full-track vocal recorder. When several inputs are available, tap the device name beside the vocal meter to change microphones. Gear and mic preferences are separate. A failed save keeps the audio available for retry or WAV export.
6. **Write lyrics** opens the focused editor. Return with Record and sing over the full beat. At the end, the visible recorder owns the take even if an earlier recorder is still in the navigation stack. **Mix it** opens Mix. On a phone, Save release is available from Mix and Takes. Explore with Suno, under Share, previews the song before anything is sent.

### Recording regression checks

| What can go wrong | How to check |
| --- | --- |
| A silent interface stays armed when a beat starts on inputs 3–4 | Arm in Auto with no signal. Send the first hit on 3–4, then a louder signal on 1–2. Check the active pair, saved peak and first sample. Repeat with a fixed pair and each mono side. |
| Stop controls disappear below the fold | Check a short phone, landscape phone and landscape tablet. Both stop actions should remain visible without scrolling. |
| A previous recorder takes the audio after editing lyrics | Switch microphones, write a line, return to Record and let a full take end. Confirm one saved take, no false error, and the same microphone. |
| A finished mix loses its source or lyrics | Check Explore with Suno without sending. Save a release from Mix, then verify the source session ID, selected take and lyrics. |

The browser journey uses synthetic inputs and a real Web Audio worklet. Before shipping, repeat with an MPC or another instrument, a multichannel interface and headphones on a physical phone. Listen for the first transient, stereo separation and vocal alignment. Test muting, unplugging during capture, reopening the release after relaunch and checking a second device after opt-in sync. Use a disposable session.

## Vocal studio

The beat and live mic input sit beside the lyrics on wide screens and above them on phones and portrait tablets. The fixed bottom transport offers rehearsal without a mic. Starting a take cues the full track from zero unless the artist has explicitly chosen a loop or vocal replacement. Stop & save keeps the take. Redo only replaces it once the new recording has been saved.

Edit lyrics opens the session editor with the cursor in the text. The size controls in both views save one relative adjustment per device across songs. Focus mode starts larger. Optional auto-scroll follows the fraction of the backing track played, starting over on each loop. Scroll manually to take control. Hide the lyrics to freestyle.

## Recording rules

- Start on the full backing track at zero. Stopping early leaves the rest of the backing in the song. A voice-only session uses a silent timing track equal to the first recording and stores the actual vocal as take one.
- Under Connect gear, select Start on sound, Start now, or Listen for a moment. Listening holds at most a minute of stereo audio plus a block. Keep copies the last 15, 30 or 60 seconds available before trimming. The input continues until stopped. Unsaved history clears on stop or disconnect.
- Select section starts on the bar under the playhead and runs four bars. Each edge moves one beat at a time, and a dragged edge lands on the nearest beat. Bars are counted from the start of the beat at its tempo, and the end can also rest on the end of the track. Without a tempo, the section starts at the playhead, runs ten seconds and moves in half seconds. Practice repeats the selected range on the playback clock. A full-track lead without bar swaps also offers Replace vocal. It preserves the original take and the unselected audio, uses up to two seconds of lead-in and crossfades within the selected range. Stopping early preserves the old tail. A practice selection never limits sharing.
- The recorder’s Recording options retain the older 8 and 16 bar recording workflow. Only takes made this way repeat their selected backing until the longest stacked vocal ends, rounded to a bar. Changing the next recording mode never rewrites a take.
- Auditioning another take preserves the lead. Use as lead commits the choice. A project with best-bar edits still supports its original bar editor.
- The session collapses the 224-point rail below 1312 points of available width, stacks the inspector below 960, and shortens the timeline on phones while editing. The narrowest layouts retain a fixed transport and scrollable controls.

## What happens to a song

```mermaid
flowchart LR
  W[Welcome or Library] -->|Connect gear| C[Check input]
  C -->|Arm| R[Record beat]
  R -->|Save| T[Takes]
  W -->|Import audio| T
  W -->|Resume| V[Record vocals]
  T <-->|Add or audition takes| V
  V -->|Mix it| M[Mix]
  T <-->|Pick a lead or mix the beat alone| M
  M <-->|Audition or keep a master| A[Compare]
  M --> F[Title, credits and cover]
  F -->|Save version| P[Finished player]
  P <-->|Play or browse| L[Releases]
  P -->|Another version| V
  P --> D[Download, stems or link]
  P --> S[Snippet]
  P --> U[Explore with Suno]
  R -->|Write failed| H[Hold audio]
  V -->|Write failed| H
  H -->|Retry beat| T
  H -->|Retry take| V
  H -->|Download| X[Recovery WAV]
```

- **One working beat.** Switching beats changes the project under Record, Takes and Mix. A beat can be mastered without a vocal. Recording a new version reopens the original beat. Deleting a finished version leaves the underlying source available.
- **One saved mix per project.** The normal editor saves changes as you go. Compare renders the current sound and three alternative master styles on demand, using the existing DSP. Closing a preview is reversible because it makes no change. Keeping one replaces just the master settings and clears its manual chain override in one undo step.
- **Creative tools.** Cover scenes use the existing photo workflow. Explore with Suno, opened from Share or a finished release, saves prompt edits by direction with the project. These follow normal library backup settings. Copy the text separately. Suno receives a full mastered WAV and title only when explicitly sent. Sign-in returns to preview with a source and version check. A changed source requires a new preview.
- **Capture comes first.** When a live recording or unsaved capture is held, the top and bottom navigation step aside. Failed writes keep the audio available for retry or WAV download. The dedicated capture recovery screen requires a second tap to discard.

## Interaction and state inventory

| Surface | Primary path | Other states and recovery |
| --- | --- | --- |
| Launch | WAVFWD mark and moving signal, then resume or welcome | Reduced motion, fonts loading, unreadable library retry without overwrite |
| Welcome | Voice alone, import audio, or connect gear | Cancel, unsupported format, size limit, no permission, explore without account, return from Settings |
| Library | Play, search, resume or start another session | Empty, completed beats, file drop, switch projects, delete with undo, unsaved changes |
| Capture | Select input and pair, check stereo levels, arm or manual start | Permission, change device, clipping, no signal, cancel, auto-stop, retry or recover WAV |
| Setup | Microphone, latency estimate, clicks or clap/tap, fine adjustment | Muted, disconnected, failed measurement, stored correction by device pair |
| Record | Record over full track, count in, cancel or stop | Shift loop by drag or steps, multiple passes, redo, punch, layer, lyrics, artist view, interruption, retry save or export |
| Takes | Rename, hear a take, pick lead, write lyrics | Beat only, edit tempo/key, Best bars, doubles, hooks and ad-libs, level/pan, undo, alternate artist |
| Mix | Audition raw vs polished, tweak vocal, beat and master | Switch styles, presets, chain controls, undo/redo, render delay and failure, stems, beat-only mode |
| Compare | Tap a master, listen, scrub and keep a version | Current, rendering, retry by reselecting, dismiss with no changes, undo after keep |
| Finish | Title, artist, producer and optional cover, save a version | Photo, cutout, scene, AI prompt and permissions, allowance, failure, skip or replace art |
| Releases | Search and play, expand, skip, return or record another version | Empty, no matches, queue, delete without losing source, reopen finished version, remaster |
| Share | Choose recipient or file set, send or save | Format and loudness, WAV/M4A fallback, ZIP, credits/splits, listening links, timed notes, revoke, Suno authorization, retry and sign out |
| Snippet | Pick stretch, length, shape and caption, render and share | Timed lyrics, line offsets, producer, unsupported video, errors and cancellation |
| Profile and settings | Artist, producer, connected accounts and audio preferences | Guest, sign-in and return, backup opt-out, pending/full/skipped, restore missing projects by code, privacy, deletion and offline erase |
| Public playback | Open listening link, play and annotate time | Missing or removed song, empty notes, submit error |

## How the identity works

| Element | Product behavior |
| --- | --- |
| Wave mark and portrait | Intro, first beat, launcher, homescreen icons and web install metadata. The portrait stays outside the personal music collection. |
| Signal lime on charcoal | Primary action, selected item, active waveform and level. Red marks recording, clipping, destructive actions and failures. Text, checks and shapes convey state as well. |
| Inter and Space Grotesk | Heavy, tight song and screen titles. Tabular clocks show tenths. Supporting text follows the existing system text scale. |
| Motion | The launch wave clears without blocking input. A selected tab responds, new take cards rise into place, and the red disc turns into a stop square. Reduced motion suppresses the launch sequence, scale animations and pulsing. |
| Phone and desktop | Phone keeps the core transport within reach. A wide recorder places the deck beside the transport or displays lyrics beside the recording controls. Mix keeps the active chain beside the timeline on wider windows. Desktop Releases can play beside the grid. |

## Validation and release boundaries

The Expo app in `mobile/` is the implementation. Its production web bundle, local backend and isolated browser profiles exercise the recording, rendering and persistence paths. The legacy Vite prototype at the root remains separate.

Run these from `mobile/` with Expo on port 8081 and the local test backend configured. Keep each independent browser run in a fresh test profile. The main suite uses simulated failures and deletes its own test data.

```sh
npm run typecheck
npm test
npm run lint
node test/workspace.mjs
node test/workspace.mjs guide
node test/workspace.mjs gear
node test/workspace.mjs interface
node test/workspace.mjs voice
node test/workspace.mjs listen
node test/workspace.mjs section
node test/e2e.mjs wavfwd
node test/e2e.mjs recovery
STILL=1 TEXT=22.4px VIEW=320x650 node test/e2e.mjs wavfwd
VIEW=1280x860 node test/e2e.mjs wavfwd
```

The old all-in-one browser journeys in `test/e2e.mjs` and `test/e2e-review.mjs` contain selectors from the previous navigation. Only the named journeys above have been migrated or added for this build. Production account actions, remote AI generation, publishing, cross-device restore and real hardware need separate checks.

The native UI bundles can be exported for iOS and Android. Native recording and persistence remain separate engineering work in `src/engine/engine.ts` and `src/data/db.ts`. The production audio path currently runs on web. The Suno handoff depends on browser storage. Test mic permissions, device routing, background interruptions, persistence after relaunch, authentication and store assets on real devices before release. macOS packaging, billing, distribution and production deployment are outside this redesign.
