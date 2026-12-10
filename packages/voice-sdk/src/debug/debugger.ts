/**
 * A small in-memory debugger for a voice session.
 *
 * It follows the `debug` event, keeps the latest routing decisions and can save
 * transcripts for a test replay. It never records audio.
 */

import type { VoiceSession } from "../core/session";
import type {
  TurnResult,
  VoiceDebugRecord,
  VoiceDebugTurn,
  VoiceDebugger,
  VoiceDebuggerSnapshot,
} from "../types";

const MAX_ENTRIES = 60;
const MAX_RECORDED = 200;

export function createVoiceDebugger(voice: VoiceSession): VoiceDebugger {
  let entries: VoiceDebugTurn[] = [];
  let recorded: VoiceDebugRecord[] = [];
  let recording = false;
  let replaying = 0;
  let disposed = false;
  let snapshot: VoiceDebuggerSnapshot = { entries, recorded, recording };
  const listeners = new Set<() => void>();

  const publish = () => {
    snapshot = { entries, recorded, recording };
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // A broken debug panel must not take down the voice session.
      }
    }
  };

  const off = voice.on("debug", (turn) => {
    if (disposed) return;
    const entry = replaying > 0 ? { ...turn, replayed: true } : turn;
    entries = [entry, ...entries].slice(0, MAX_ENTRIES);
    if (recording && replaying === 0) {
      recorded = [
        ...recorded,
        {
          transcript: turn.transcript,
          source: turn.source,
          commandsOnly: turn.commandsOnly,
          confirmations: [...turn.confirmations],
        },
      ].slice(-MAX_RECORDED);
    }
    publish();
  });

  return {
    get entries() {
      return snapshot.entries;
    },
    get recorded() {
      return snapshot.recorded;
    },
    get recording() {
      return snapshot.recording;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    startRecording() {
      if (disposed || recording) return;
      recording = true;
      publish();
    },
    stopRecording() {
      if (!recording) return;
      recording = false;
      publish();
    },
    clear() {
      entries = [];
      recorded = [];
      publish();
    },
    async replay(records = snapshot.recorded) {
      if (disposed) return [];
      // Replay drives the real session. It must never answer a live prompt or
      // interleave with a live microphone turn.
      if (voice.pendingConfirmation) {
        throw new Error("[lyra] replay() is blocked while a confirmation is pending.");
      }
      if (voice.listening) {
        throw new Error("[lyra] replay() is blocked while the microphone is listening.");
      }
      const state = voice.getState();
      if (state === "processing" || state === "speaking") {
        throw new Error("[lyra] replay() is blocked while a turn is processing or speaking.");
      }
      // Two replays would interleave commands and confirmation answers.
      if (replaying > 0) throw new Error("[lyra] replay() is already running.");
      const list = [...records];
      if (!list.length) return [];

      replaying += 1;
      try {
        const results: TurnResult[] = [];
        for (const record of list) {
          if (disposed) break;
          // Repeat the recorded yes/no decisions instead of waiting for a person,
          // and default to no when a fixture has no decision.
          const decisions = [...(record.confirmations ?? [])];
          let decisionIndex = 0;
          const off = voice.on("confirmation", (event) => {
            if (event.state !== "pending") return;
            const decision = decisions[decisionIndex];
            decisionIndex += 1;
            const matched = Boolean(decision && decision.question === event.question);
            const answer = matched ? decision!.answer : false;
            const source = matched && decision!.source === "speech" ? "voice" : "typed";
            // The replay's own dispatch owns the turn and reports its errors.
            void voice.dispatch(answer ? "yes" : "no", { source }).catch(() => {});
          });

          try {
            results.push(
              await voice.dispatch(record.transcript, {
                source: record.source === "speech" ? "voice" : "typed",
                commandsOnly: record.commandsOnly,
              }),
            );
          } finally {
            off();
          }
        }
        return results;
      } finally {
        replaying -= 1;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      listeners.clear();
    },
  };
}
