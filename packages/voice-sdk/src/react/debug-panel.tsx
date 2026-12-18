import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createVoiceDebugger } from "../debug/debugger";
import type {
  CommandCandidate,
  VoiceDebugTiming,
  VoiceDebugTurn,
  VoiceDebugger,
} from "../types";
import { useVoice } from "./context";

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

const STATUS_LABEL: Record<CommandCandidate["status"], string> = {
  winner: "won",
  "below-threshold": "below threshold",
  "lower-score": "lower score",
  "tie-break": "tie-break",
  gated: "gated",
  "gate-error": "when() error",
  unmatched: "no match",
};

const TIMING: Array<{ label: string; key: keyof VoiceDebugTiming; title: string }> = [
  { label: "Wait", key: "queuedMs", title: "From the last final result to routing." },
  { label: "Match", key: "matchMs", title: "Time to score every command." },
  { label: "Confirm", key: "confirmationMs", title: "Time spent waiting for yes/no answers." },
  { label: "Run", key: "runMs", title: "Command, assistant or dictation work." },
  { label: "Total", key: "totalMs", title: "The whole dispatch." },
];

function score(value: number): string {
  return value.toFixed(3);
}

function duration(ms: number): string {
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 10) return `${ms.toFixed(1)} ms`;
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  return `${(ms / 1_000).toFixed(2)} s`;
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour12: false });
}

function thresholdText(value: number): string {
  return String(Number(value.toFixed(6)));
}

function Candidate({
  candidate,
  threshold,
  index,
}: {
  candidate: CommandCandidate;
  threshold: number;
  index: number;
}) {
  const width = `${Math.max(0, Math.min(100, candidate.score * 100))}%`;
  const marker = `${Math.max(0, Math.min(100, threshold * 100))}%`;
  const slots = candidate.slots ? Object.entries(candidate.slots) : [];

  return (
    <li className="lv-debug__candidate" data-status={candidate.status}>
      <div className="lv-debug__candidate-top">
        <span className="lv-debug__index">{index + 1}</span>
        <code className="lv-debug__id" title={candidate.label}>
          {candidate.id}
        </code>
        <span className="lv-debug__status" data-status={candidate.status}>
          {STATUS_LABEL[candidate.status]}
        </span>
        <span className="lv-debug__score">{score(candidate.score)}</span>
      </div>
      {(candidate.phrase || slots.length > 0) && (
        <div className="lv-debug__phrase-row">
          {candidate.phrase && <code className="lv-debug__phrase">{candidate.phrase}</code>}
          {slots.length > 0 && (
            <span className="lv-debug__slots">
              {slots.map(([key, value]) => `${key}=${value}`).join(" · ")}
            </span>
          )}
        </div>
      )}
      {candidate.phraseScore !== undefined &&
        (candidate.phraseScore !== candidate.score || candidate.priority !== 0) && (
          <span
            className="lv-debug__adjust"
            title="Priority adds 0.001 per point to the phrase score."
          >
            phrase {score(candidate.phraseScore)} · priority {candidate.priority}
          </span>
        )}
      <div
        className="lv-debug__bar"
        role="progressbar"
        aria-label={`${candidate.id} score`}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={candidate.score}
      >
        <span className="lv-debug__fill" style={{ width }} />
        <i className="lv-debug__marker" style={{ left: marker }} aria-hidden="true" />
      </div>
      <p className="lv-debug__reason">{candidate.reason}</p>
    </li>
  );
}

function TurnDetail({ turn, compact = false }: { turn: VoiceDebugTurn; compact?: boolean }) {
  const candidates = compact ? turn.candidates.slice(0, 5) : turn.candidates;
  const hiddenCandidates = turn.candidates.length - candidates.length;

  return (
    <div className="lv-debug__turn">
      <p className="lv-debug__quote">“{turn.transcript}”</p>
      <div className="lv-debug__meta">
        <span className="lv-debug__pill" data-source={turn.source}>
          {turn.source}
        </span>
        <span className="lv-debug__pill">
          {turn.result.kind}
          {turn.winnerId ? `: ${turn.winnerId}` : ""}
        </span>
        {turn.commandsOnly && <span className="lv-debug__pill">commands only</span>}
        {turn.replayed && <span className="lv-debug__pill">replay</span>}
        <span className="lv-debug__time">{clock(turn.at)}</span>
      </div>
      <p className="lv-debug__explain">{turn.explanation}</p>

      <dl className="lv-debug__timing">
        {TIMING.map(({ label, key, title }) => (
          <div key={key} title={title}>
            <dt>{label}</dt>
            <dd>{duration(turn.timing[key])}</dd>
          </div>
        ))}
      </dl>

      {turn.confirmations.length > 0 && (
        <div className="lv-debug__confirmations">
          {turn.confirmations.map((item, index) => (
            <div key={`${item.question}-${index}`}>
              <span data-answer={item.answer ? "yes" : "no"}>
                {item.answer ? "yes" : "no"}
              </span>
              <span title={item.question}>{item.question}</span>
              {item.state && <em>{item.state}</em>}
            </div>
          ))}
        </div>
      )}

      <div className="lv-debug__section-head">
        <h3>Command candidates</h3>
        <span>
          {hiddenCandidates > 0 ? `top ${candidates.length} of ${turn.candidates.length} · ` : ""}
          threshold {thresholdText(turn.threshold)}
        </span>
      </div>
      {candidates.length ? (
        <ol className="lv-debug__candidates">
          {candidates.map((candidate, index) => (
            <Candidate
              key={candidate.id}
              candidate={candidate}
              threshold={turn.threshold}
              index={index}
            />
          ))}
        </ol>
      ) : (
        <p className="lv-debug__empty-line">No commands are registered.</p>
      )}
      {hiddenCandidates > 0 && (
        <p className="lv-debug__empty-line">
          {hiddenCandidates} lower-scoring {hiddenCandidates === 1 ? "command" : "commands"} hidden.
        </p>
      )}
    </div>
  );
}

export interface VoiceDebugPanelProps {
  /** Open the panel when it mounts. The closed panel still records history. */
  defaultOpen?: boolean;
  /** Number of recent turns to show. Default 12. */
  limit?: number;
  /** Start recording turns when the panel mounts. */
  autoRecord?: boolean;
  /** Show the latest turn and top five candidates only; hide record, replay and history. */
  compact?: boolean;
  className?: string;
}

/**
 * A floating debug panel. Mount it inside `<VoiceProvider>`.
 * It shows the transcript, every candidate score, why a command lost and the
 * timing. Record turns, then replay them through the same session for a test.
 * `compact` gives a small, read-only latest-turn view for a live app.
 */
export function VoiceDebugPanel({
  defaultOpen = false,
  limit = 12,
  autoRecord = false,
  compact = false,
  className,
}: VoiceDebugPanelProps) {
  const { voice } = useVoice();
  const [debug, setDebug] = useState<VoiceDebugger | null>(null);

  // Create in an effect, not in a state initializer: StrictMode runs an
  // initializer twice and the discarded debugger would stay subscribed.
  useEffect(() => {
    const created = createVoiceDebugger(voice);
    setDebug(created);
    return () => created.dispose();
  }, [voice]);

  // A later prop change must not replace the debugger and lose its history.
  useEffect(() => {
    if (autoRecord) debug?.startRecording();
  }, [autoRecord, debug]);

  if (!debug) return null;
  return (
    <VoiceDebugPanelBody
      debug={debug}
      defaultOpen={defaultOpen}
      limit={limit}
      compact={compact}
      className={className}
    />
  );
}

function VoiceDebugPanelBody({
  debug,
  defaultOpen,
  limit,
  compact,
  className,
}: {
  debug: VoiceDebugger;
  defaultOpen: boolean;
  limit: number;
  compact: boolean;
  className?: string;
}) {
  const snapshot = useSyncExternalStore(debug.subscribe, debug.getSnapshot, debug.getSnapshot);
  const { voice, listening, state } = useVoice();
  const [open, setOpen] = useState(defaultOpen);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open && !wasOpen.current) closeRef.current?.focus();
    else if (!open && wasOpen.current) toggleRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // Replay drives the live session; never do that under a live prompt or mic.
  const busy = state === "processing" || state === "speaking";
  const blockedReason = listening
    ? "Stop listening before replay."
    : voice.pendingConfirmation
      ? "Answer the confirmation before replay."
      : busy
        ? "Wait for the current turn to finish before replay."
        : null;
  const entries = snapshot.entries;
  const visible = entries.slice(0, Math.max(1, limit));
  const selected = compact
    ? visible[0]
    : ((selectedId === null ? visible[0] : visible.find((entry) => entry.id === selectedId)) ??
      visible[0]);

  const clear = () => {
    debug.clear();
    setSelectedId(null);
    setReplayError(null);
  };

  const replay = async () => {
    if (replaying || !snapshot.recorded.length) return;
    if (blockedReason) {
      setReplayError(blockedReason);
      return;
    }
    setReplaying(true);
    setReplayError(null);
    try {
      await debug.replay();
      setSelectedId(null);
    } catch (error) {
      setReplayError(error instanceof Error ? error.message : "Replay failed.");
    } finally {
      setReplaying(false);
    }
  };

  const toggleRecording = () => {
    if (snapshot.recording) debug.stopRecording();
    else debug.startRecording();
  };

  return (
    <div
      className={cx("lv-debug", compact && "lv-debug--compact", className)}
      data-open={open ? "true" : "false"}
    >
      {open && (
        <section className="lv-debug__panel" role="region" aria-label="Voice debug">
          <header className="lv-debug__head">
            <div className="lv-debug__heading">
              <span className="lv-debug__eyebrow">Development</span>
              <h2 className="lv-debug__title">Voice debug</h2>
            </div>
            <div className="lv-debug__actions">
              {compact ? null : (
                <>
                  <button
                    type="button"
                    className="lv-debug__button"
                    aria-pressed={snapshot.recording}
                    onClick={toggleRecording}
                  >
                    {snapshot.recording ? "Stop" : "Record"}
                  </button>
                  <button
                    type="button"
                    className="lv-debug__button"
                    onClick={clear}
                    disabled={!entries.length && !snapshot.recorded.length}
                  >
                    Clear
                  </button>
                </>
              )}
              <button
                ref={closeRef}
                type="button"
                className="lv-debug__close"
                onClick={() => setOpen(false)}
                aria-label="Close voice debug"
              >
                ×
              </button>
            </div>
          </header>

          <div className="lv-debug__body">
            {selected ? (
              <TurnDetail turn={selected} compact={compact} />
            ) : (
              <div className="lv-debug__empty">
                <p>No turns yet.</p>
                <p>Say or type a command. The transcript, candidate scores and timing appear here.</p>
              </div>
            )}

            {compact ? null : (
              <>
                <div className="lv-debug__record">
                  <div className="lv-debug__record-state">
                    <strong>{snapshot.recorded.length}</strong>
                    <span>
                      {snapshot.recorded.length === 1 ? "turn recorded" : "turns recorded"}
                    </span>
                    {snapshot.recording && <em>recording</em>}
                  </div>
                  <button
                    type="button"
                    className="lv-debug__button lv-debug__button--accent"
                    onClick={replay}
                    disabled={!snapshot.recorded.length || replaying || Boolean(blockedReason)}
                    title={blockedReason ?? undefined}
                  >
                    {replaying ? "Replaying…" : "Replay"}
                  </button>
                </div>
                {blockedReason && <p className="lv-debug__note">{blockedReason}</p>}
                {replayError && <p className="lv-debug__error">{replayError}</p>}

                {visible.length > 0 && (
                  <div className="lv-debug__section">
                    <div className="lv-debug__section-head">
                      <h3>Recent</h3>
                      {selectedId !== null && (
                        <button
                          type="button"
                          className="lv-debug__link"
                          onClick={() => setSelectedId(null)}
                        >
                          Latest
                        </button>
                      )}
                    </div>
                    <ul className="lv-debug__history">
                      {visible.map((entry) => (
                        <li key={entry.id}>
                          <button
                            type="button"
                            data-active={entry.id === selected?.id ? "true" : undefined}
                            onClick={() => setSelectedId(entry.id)}
                          >
                            <span>{entry.transcript || "(empty)"}</span>
                            <em>{entry.winnerId ?? entry.result.kind}</em>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="lv-debug__note">
                  Replay repeats recorded yes/no answers and runs the commands again.
                  Recording lives in memory only.
                </p>
              </>
            )}
          </div>
        </section>
      )}

      <button
        ref={toggleRef}
        type="button"
        className="lv-debug__toggle"
        aria-expanded={open}
        aria-label={open ? "Close voice debug panel" : "Open voice debug panel"}
        onClick={() => setOpen((value) => !value)}
      >
        <span
          className="lv-debug__toggle-dot"
          data-recording={snapshot.recording ? "true" : undefined}
          aria-hidden="true"
        />
        <span>Voice debug</span>
        {entries.length > 0 && <span className="lv-debug__count">{entries.length}</span>}
      </button>
    </div>
  );
}
