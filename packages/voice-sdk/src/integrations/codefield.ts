/**
 * Codefield recognition provider.
 *
 * Codefield owns the command grammar, the editor and confirmation. This module
 * only turns Lyra's recognition adapter into Codefield's small provider contract:
 * transcripts in, no intent parsing, no editor access.
 *
 * Loaded as a browser ESM bundle, it registers itself when
 * `window.CodefieldVoice` exists. The browser module can also call
 * `registerCodefieldProvider()` if it loads the bundle later.
 */

import { createWhisperRecognition, type WhisperOptions } from "../input/whisper";
import type { RecognitionAdapter, VoiceError, VoiceErrorCode } from "../types";
import { LYRA_VERSION } from "../version";

export const CODEFIELD_PROVIDER_ID = "lyra";
export const CODEFIELD_PROVIDER_PRIORITY = 10;

export interface CodefieldVoiceError {
  code: string;
  message: string;
  fatal?: boolean;
}

export interface CodefieldRecognizerOptions {
  continuous?: boolean;
  interimResults?: boolean;
  language?: string;
  onstart?: () => void;
  onpartial?: (text: string) => void;
  onfinal?: (text: string) => void;
  onerror?: (error: CodefieldVoiceError) => void;
  onend?: () => void;
}

export interface CodefieldRecognizer {
  start(): void | Promise<void>;
  stop(): void;
  abort(): void;
}

export interface CodefieldProvider {
  schema: 1;
  id: typeof CODEFIELD_PROVIDER_ID;
  label: string;
  version: string;
  transport: "local";
  priority: number;
  privacy: string;
  createRecognizer(options?: CodefieldRecognizerOptions): CodefieldRecognizer;
}

export interface CodefieldProviderOptions {
  /** Override the engine in tests or for a host with its own recogniser. */
  createRecognition?: (language?: string) => RecognitionAdapter;
  /** Options for the default on-device Whisper adapter. */
  whisper?: WhisperOptions;
  version?: string;
  priority?: number;
}

interface CodefieldVoiceHost {
  registerProvider?: (provider: CodefieldProvider) => unknown;
}

interface CodefieldScope {
  CodefieldVoice?: CodefieldVoiceHost;
}

type MappedError = readonly [code: string, fatal: boolean];

/** Codefield error codes and fatal flags, mapped from Lyra's codes. */
const ERROR_CODES: Partial<Record<VoiceErrorCode, MappedError>> = {
  "permission-denied": ["not-allowed", true],
  microphone: ["audio-capture", true],
  language: ["language-not-supported", true],
  "not-supported": ["not-supported", true],
  network: ["network", true],
  provider: ["provider", true],
  "no-speech": ["no-speech", false],
  aborted: ["aborted", false],
  recognition: ["recognition", false],
};

/** A host callback must never break the capture or transcription loop. */
function safe<T extends unknown[]>(
  callback: ((...args: T) => void) | undefined,
  ...args: T
): void {
  if (!callback) return;
  try {
    callback(...args);
  } catch {
    // The session keeps running.
  }
}

function mapError(error: VoiceError): CodefieldVoiceError {
  const mapped: MappedError = ERROR_CODES[error.code] ?? [error.code || "recognition", false];
  return {
    code: mapped[0],
    message: String(error.message || "Lyra speech recognition failed."),
    fatal: mapped[1],
  };
}

type RecognizerPhase = "idle" | "starting" | "listening" | "stopping";

/** Suppress an adapter that repeats one final result in the same utterance. */
const DUPLICATE_FINAL_MS = 400;

function createRecognizer(
  options: CodefieldRecognizerOptions,
  createRecognition: (language?: string) => RecognitionAdapter,
): CodefieldRecognizer {
  const adapter = createRecognition(options.language);
  let phase: RecognizerPhase = "idle";
  let session = 0;
  let lastFinalText = "";
  let lastFinalAt = 0;

  /** Close the current session and invalidate every pending start. */
  const close = (): boolean => {
    if (phase === "idle") return false;
    phase = "idle";
    session += 1;
    return true;
  };

  const isIdle = (): boolean => phase === "idle";

  const finish = () => {
    if (close()) safe(options.onend);
  };

  const release = () => {
    try {
      adapter.abort();
    } catch {
      // The session is ending either way.
    }
  };

  /** Close the session and release its microphone. False if it already ended. */
  const teardown = (): boolean => {
    if (!close()) return false;
    release();
    return true;
  };

  const report = (error: VoiceError, forceFatal = false) => {
    if (phase === "idle") return;
    const normalized = mapError(error);
    if (forceFatal) normalized.fatal = true;
    if (!normalized.fatal) {
      safe(options.onerror, normalized);
      return;
    }
    // Close first: a final emitted by abort() must not reach the editor.
    if (!teardown()) return;
    safe(options.onerror, normalized);
    // A host that restarted from onerror already owns the next session.
    if (isIdle()) safe(options.onend);
  };

  adapter.onResult((result) => {
    // Stop means discard. A final that arrives during teardown must not edit.
    if (phase === "idle" || phase === "stopping") return;
    const text = result.transcript.trim();
    if (!text) return;
    if (result.isFinal) {
      const now = Date.now();
      if (text === lastFinalText && now - lastFinalAt < DUPLICATE_FINAL_MS) return;
      lastFinalText = text;
      lastFinalAt = now;
      safe(options.onfinal, text);
    } else {
      // New speech ends the duplicate window, so a real repeated command passes.
      lastFinalText = "";
      lastFinalAt = 0;
      if (options.interimResults !== false) safe(options.onpartial, text);
    }
  });

  adapter.onError((error) => report(error));
  adapter.onEnd(() => finish());

  return {
    start() {
      if (phase !== "idle") return;
      const id = ++session;
      phase = "starting";
      lastFinalText = "";
      lastFinalAt = 0;

      let pending: void | Promise<void>;
      try {
        pending = adapter.start({
          continuous: options.continuous !== false,
          lang: options.language || "en-US",
        });
      } catch (cause) {
        // A synchronous end, error or host restart already settled this session.
        if (phase !== "starting" || session !== id) return;
        report(
          {
            code: "recognition",
            message: "Could not start Lyra speech recognition.",
            cause,
          },
          true,
        );
        return;
      }

      const ready = () => {
        if (phase !== "starting" || session !== id) return;
        phase = "listening";
        safe(options.onstart);
      };

      if (pending && typeof pending.then === "function") {
        return Promise.resolve(pending).then(ready, (cause: unknown) => {
          // Whisper reports a capture failure through onError first. If an
          // adapter rejects without that event, settle this session here.
          if (phase !== "starting" || session !== id) return;
          report(
            {
              code: "recognition",
              message: "Could not start Lyra speech recognition.",
              cause,
            },
            true,
          );
        });
      }

      ready();
    },
    stop() {
      if (phase === "idle" || phase === "stopping") return;
      const id = session;
      phase = "stopping";
      try {
        adapter.stop();
      } catch {
        // stop() may emit end (and let a host restart) before it throws.
        if (session !== id) return;
        if (teardown()) safe(options.onend);
      }
    },
    abort() {
      if (teardown()) safe(options.onend);
    },
  };
}

/** Codefield sends BCP-47 tags; an English-only model expects "english". */
function whisperLanguage(language: string | undefined): string | undefined {
  if (!language) return undefined;
  return /^en(?:[-_]|$)/i.test(language) ? "english" : language;
}

/** Build the provider Codefield registers. No microphone opens until start(). */
export function createCodefieldProvider(options: CodefieldProviderOptions = {}): CodefieldProvider {
  const createRecognition =
    options.createRecognition ??
    ((language?: string) =>
      createWhisperRecognition({
        ...options.whisper,
        language: whisperLanguage(language) ?? options.whisper?.language,
      }));

  return {
    schema: 1,
    id: CODEFIELD_PROVIDER_ID,
    label: "Lyra",
    version: options.version ?? LYRA_VERSION,
    transport: "local",
    priority: options.priority ?? CODEFIELD_PROVIDER_PRIORITY,
    privacy:
      "Audio is transcribed on this device and never uploaded. The speech runtime and model download once from a public CDN.",
    createRecognizer(recognizerOptions = {}) {
      return createRecognizer(recognizerOptions, createRecognition);
    },
  };
}

/**
 * Register with a Codefield page. Returns false when the page has not installed
 * its voice bridge yet; callers can retry after the module loads.
 */
export function registerCodefieldProvider(
  scope: CodefieldScope = globalThis as unknown as CodefieldScope,
  provider: CodefieldProvider = createCodefieldProvider(),
): boolean {
  const host = scope?.CodefieldVoice;
  if (!host || typeof host.registerProvider !== "function") return false;
  try {
    host.registerProvider(provider);
    return true;
  } catch (error) {
    if (typeof console !== "undefined") {
      console.warn("Lyra could not register with CodefieldVoice.", error);
    }
    return false;
  }
}

// The Codefield page installs its boot queue before this module loads, or the
// live bridge by the time a later import resolves. Both paths are safe.
if (typeof window !== "undefined") {
  registerCodefieldProvider(window as unknown as CodefieldScope);
}
