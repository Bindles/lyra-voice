# Changelog

All notable changes to Lyra are recorded here. The format follows Keep a Changelog, and
the project uses semantic versioning once it reaches 1.0.0.

## [1.1.0] — 2026-12-11

First npm release.

### Added

- Voice debugger: a `debug` event for every routed turn with the transcript, every
  command candidate and score, why each command lost, the winner, yes/no decisions and
  wait/match/confirm/run/total timing. `createVoiceDebugger(voice)` keeps a history and
  records transcripts, confirmation decisions and `commandsOnly`; `replay()` repeats the
  recorded answers and denies a missing one, so risky commands do not wait.
  `<VoiceDebugPanel>` in `@lyra/voice/react` renders the same data in a development panel
  with record and replay controls; its CSS is the separate `@lyra/voice/debug.css` import,
  so apps that do not mount the panel do not ship it. The `compact` mode shows the latest
  turn and top five candidates with no record, replay or history controls, for a small
  read-only live view. The session builds the full candidate list only while a `debug`
  listener is attached, so production turns keep the fast route.
- Adoption kit: a five-minute quickstart plus runnable plain TypeScript, React and
  Next.js starters, all starting with “make it blue”.
- Codefield recognition provider: a single-file browser ESM bundle with no private
  Lyra imports that registers through `window.CodefieldVoice` as a recognition-only
  provider. The Whisper runtime loads from jsDelivr. It uses on-device
  Whisper, leaves commands, the editor and confirmation in Codefield, and ships with a
  SHA-256 manifest. Codefield's loader is opt-in and keeps Browser speech as fallback.
  The same factory is exported as `@lyra/voice/codefield` for hosts that bundle their own
  app; stop discards a final that arrives during teardown.
- Confirmation helper for risky voice commands: `voice.confirm(question, options?)`
  accepts a spoken or typed yes/no answer and resolves true only for a clear yes. No,
  timeout, stop, cancel, a replacement check and dispose resolve false. The `confirmation`
  event and `pendingConfirmation` property drive a prompt; `cancelConfirmation()` closes
  it. The command facade and the React provider expose the same methods, and the timeout
  is configurable with `confirmationTimeoutMs`.

## [1.0.0] — 2026-12-09

First stable source and live-demo release. The voice layer, the React UI and the
playground are complete. This version was not published to npm.

### Added

- Command palette (`Ctrl`/`⌘`+`K`) over the live command registry: fuzzy search across
  names, descriptions and spoken examples, group filters, recents, keyboard navigation,
  locked rows for commands that need a build, and `Shift`+`Enter` to send any text to
  the build workflow.
- Workflow strip above the editor: Request → Review → Run, one next action per state,
  its own build field, elapsed time, Stop, Try a fix and Explain.
- Review selection: choose hunks and individual added lines, drop added logs from a
  mixed change, keep all, and refuse a selection that does not parse. The review card
  is the only place that keeps or discards.
- Build card with follow-up and target context, checks, live preview, failure reason,
  Why?, Fix it with an optional hint, and Dismiss.
- `match()` on the session and `commandsOnly` dispatch, so a host can check availability
  before running a command and stale palette rows can never become dictation.
- Deploy notes for the static playground.

### Changed

- The playground console now sits under the editor, and microphone diagnostics fold into
  the bottom of the rail.
- The editor header opens in Edit mode once, then remembers a deliberate Ask choice.
- Build phase, label, headline, next action and elapsed time now come from one shared
  presenter (`buildPhase.ts`), used by both the workflow strip and the build card.
- A fix is offered only for run and check failures with a real error, matching what the
  host can actually retry.

### Fixed

- Keeping with no selected change no longer mutates the file.
- A palette row that goes stale between open and click cannot dictate into the file.
- The review hand-off cannot keep an unchecked hunk behind the card.
- Command chips wrap instead of clipping at 390 px.
- Review actions use two columns at 390 px so labels stay on one line.
- The voice dock keeps “Mic off” and the Dictation badge on one line at 1280 px.
- The Toolbox empty-state message reads from the left instead of hugging the right edge.

## [0.6.0] — previous

Context-aware voice coder, error-driven repair, check summaries, spoken follow-ups,
the build card, drafts history, local assistant and the full playground.
