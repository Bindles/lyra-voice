/**
 * A yes/no check for risky actions.
 *
 * The controller owns the pending request, its timer and its abort listener. A
 * session routes speech and typed input through it, so only an explicit yes can
 * let a delete, send or overwrite continue.
 */

import type {
  ConfirmationEvent,
  ConfirmationState,
  ConfirmOptions,
  PendingConfirmation,
} from "../types";

/** Ten seconds is long enough to answer and short enough to be safe. */
export const DEFAULT_CONFIRMATION_TIMEOUT_MS = 10_000;

export type ConfirmationSettleState = Exclude<ConfirmationState, "pending">;

/** Spoken and typed ways to say yes. */
const YES_WORDS = new Set([
  "yes",
  "yeah",
  "yea",
  "ya",
  "yep",
  "yup",
  "sure",
  "ok",
  "okay",
  "confirm",
  "confirmed",
  "absolutely",
  "definitely",
  "affirmative",
  "correct",
]);

const YES_PHRASES = new Set([
  "do it",
  "go ahead",
  "go for it",
  "of course",
  "please do",
  "i confirm",
  "yes please",
  "sure thing",
]);

/** Spoken and typed ways to say no. Any of these wins over a yes. */
const NO_WORDS = new Set([
  "no",
  "nope",
  "nah",
  "naw",
  "cancel",
  "abort",
  "stop",
  "negative",
  "never",
  "not",
  "decline",
  "dont",
  "cannot",
  "cant",
  "wont",
  "isnt",
  "arent",
  "wasnt",
  "werent",
  "didnt",
  "doesnt",
  "havent",
  "hasnt",
  "shouldnt",
  "wouldnt",
  "couldnt",
  "mustnt",
  "neednt",
  "aint",
]);

const NO_PHRASES = new Set(["keep it", "leave it", "don t"]);

/**
 * Normalize an answer. Contractions become "not" before apostrophes are
 * removed, so "don't", "can't" and "won't" can never read as an affirmative.
 */
function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/n't\b/g, " not")
    .replace(/['\u2019]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Resolve an utterance to yes or no. Anything unclear returns `null` and is
 * ignored, so a stray word can never act as a confirmation. A no anywhere in
 * the answer wins over a yes: "yes, no, wait" is not a yes.
 */
export function parseConfirmationAnswer(text: string): boolean | null {
  const normalized = normalizeAnswer(text);
  if (!normalized) return null;

  const padded = ` ${normalized} `;
  const words = normalized.split(" ");
  const noWord = words.some((word) => NO_WORDS.has(word));
  const noPhrase = [...NO_PHRASES].some((phrase) => padded.includes(` ${phrase} `));
  if (noWord || noPhrase) return false;

  if ([...YES_PHRASES].some((phrase) => padded.includes(` ${phrase} `))) return true;
  return YES_WORDS.has(words[0]!) ? true : null;
}

interface PendingEntry {
  question: string;
  startedAt: number;
  expiresAt: number;
  timeoutMs: number;
  resolve: (answer: boolean) => void;
  timer: ReturnType<typeof setTimeout> | null;
  signal?: AbortSignal;
  onAbort?: () => void;
}

export class ConfirmationController {
  private entry: PendingEntry | null = null;

  constructor(
    private readonly emit: (event: ConfirmationEvent) => void,
    private readonly defaultTimeoutMs = DEFAULT_CONFIRMATION_TIMEOUT_MS,
  ) {}

  get pending(): PendingConfirmation | null {
    if (!this.entry) return null;
    const { question, startedAt, expiresAt, timeoutMs } = this.entry;
    return { question, startedAt, expiresAt, timeoutMs };
  }

  /**
   * Ask a question and resolve true only for a clear yes. A new check replaces
   * an older one, which resolves false.
   */
  ask(question: string, options: ConfirmOptions = {}): Promise<boolean> {
    const text = question.trim() || "Are you sure?";
    this.cancel("replaced");

    const timeoutMs = Math.max(0, options.timeoutMs ?? this.defaultTimeoutMs);
    const startedAt = Date.now();
    const expiresAt = startedAt + timeoutMs;

    return new Promise<boolean>((resolve) => {
      const entry: PendingEntry = {
        question: text,
        startedAt,
        expiresAt,
        timeoutMs,
        resolve,
        timer: null,
        signal: options.signal,
      };
      this.entry = entry;

      // Install cleanup before announcing the check: a listener may answer or
      // cancel synchronously, and that must not leave an orphan timer or abort
      // listener behind.
      entry.timer = setTimeout(() => {
        if (this.entry === entry) this.settle(false, "timeout", { reason: "timeout" });
      }, timeoutMs);

      const signal = options.signal;
      if (signal && !signal.aborted) {
        entry.onAbort = () => {
          if (this.entry === entry) this.settle(false, "cancelled", { reason: "aborted" });
        };
        signal.addEventListener("abort", entry.onAbort, { once: true });
      }

      this.emit({ question: text, state: "pending", answer: null, expiresAt });

      // An already-aborted signal has no listener to fire. Check the identity
      // so a listener that replaced the check cannot be settled by the old one.
      if (signal?.aborted && this.entry === entry) {
        this.settle(false, "cancelled", { reason: "aborted" });
      }
    });
  }

  /** Parse an answer without settling the check. */
  parse(text: string): boolean | null {
    return parseConfirmationAnswer(text);
  }

  settle(
    answer: boolean,
    state: ConfirmationSettleState,
    options: {
      reason?: string;
      transcript?: string;
      source?: "speech" | "typed";
    } = {},
  ): boolean {
    const entry = this.entry;
    if (!entry) return false;

    this.entry = null;
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.signal && entry.onAbort) entry.signal.removeEventListener("abort", entry.onAbort);

    this.emit({
      question: entry.question,
      state,
      answer: state === "confirmed" ? true : false,
      expiresAt: entry.expiresAt,
      reason: options.reason,
      transcript: options.transcript,
      source: options.source,
    });
    entry.resolve(answer);
    return true;
  }

  cancel(reason = "cancelled"): boolean {
    return this.settle(false, "cancelled", { reason });
  }

  dispose(): void {
    this.cancel("disposed");
  }
}
