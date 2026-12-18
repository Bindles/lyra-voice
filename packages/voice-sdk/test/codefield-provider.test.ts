import { describe, expect, it, vi } from "vitest";
import {
  CODEFIELD_PROVIDER_ID,
  createCodefieldProvider,
  registerCodefieldProvider,
  type CodefieldRecognizer,
  type CodefieldRecognizerOptions,
} from "../src/integrations/codefield";
import { createMockRecognition } from "../src/testing/mock";
import type { RecognitionAdapter } from "../src/types";

function harness(options: CodefieldRecognizerOptions = {}) {
  const recognition = createMockRecognition();
  const calls: string[] = [];
  const errors: Array<{ code: string; fatal?: boolean; message: string }> = [];
  const provider = createCodefieldProvider({
    createRecognition: () => recognition,
    version: "test",
  });
  const recognizer = provider.createRecognizer({
    continuous: true,
    interimResults: true,
    language: "en-US",
    onstart: () => calls.push("start"),
    onpartial: (text) => calls.push(`partial:${text}`),
    onfinal: (text) => calls.push(`final:${text}`),
    onerror: (error) => errors.push(error),
    onend: () => calls.push("end"),
    ...options,
  });
  return { recognition, provider, recognizer, calls, errors };
}

describe("Codefield provider", () => {
  it("publishes the recognition-only metadata Codefield expects", () => {
    const provider = createCodefieldProvider();
    expect(provider).toMatchObject({
      schema: 1,
      id: CODEFIELD_PROVIDER_ID,
      label: "Lyra",
      transport: "local",
      priority: 10,
    });
    expect(provider.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(provider.privacy).toContain("never uploaded");
    expect(typeof provider.createRecognizer).toBe("function");
  });

  it("creates the engine only in createRecognizer and starts it only in start", () => {
    let created = 0;
    const recognition = createMockRecognition();
    const provider = createCodefieldProvider({
      createRecognition: () => {
        created += 1;
        return recognition;
      },
    });

    expect(created).toBe(0);
    const recognizer = provider.createRecognizer();
    expect(created).toBe(1);
    expect(recognition.startCount).toBe(0);

    recognizer.start();
    expect(recognition.startCount).toBe(1);
  });

  it("does not load the default model before start", () => {
    let loads = 0;
    const provider = createCodefieldProvider({
      whisper: {
        load: async () => {
          loads += 1;
          return async () => ({ text: "" });
        },
      },
    });

    expect(loads).toBe(0);
    provider.createRecognizer({ language: "en-US" });
    expect(loads).toBe(0);
  });

  it("passes the session language to the engine factory", () => {
    const languages: Array<string | undefined> = [];
    const recognition = createMockRecognition();
    const provider = createCodefieldProvider({
      createRecognition: (language) => {
        languages.push(language);
        return recognition;
      },
    });

    provider.createRecognizer({ language: "fr-FR" });
    provider.createRecognizer({ language: "en-US" });
    expect(languages).toEqual(["fr-FR", "en-US"]);
  });

  it("normalizes an English tag for the English-only model", () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("AudioContext", undefined);
    try {
      const english: string[] = [];
      const french: string[] = [];

      createCodefieldProvider()
        .createRecognizer({ language: "en-US", onerror: (error) => english.push(error.code) })
        .start();
      createCodefieldProvider()
        .createRecognizer({ language: "fr-FR", onerror: (error) => french.push(error.code) })
        .start();

      expect(english).toEqual(["not-supported"]);
      expect(french).toEqual(["language-not-supported"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("forwards partials, finals and lifecycle without interpreting text", () => {
    const { recognition, recognizer, calls } = harness();

    recognizer.start();
    recognition.emit("insert puts 42", { final: false });
    recognition.emit("insert puts 42", { final: true });
    recognition.stop();

    expect(calls).toEqual([
      "start",
      "partial:insert puts 42",
      "final:insert puts 42",
      "end",
    ]);
  });

  it("keeps partials out when the host turns interim results off", () => {
    const { recognition, recognizer, calls } = harness({ interimResults: false });

    recognizer.start();
    recognition.emit("und", { final: false });
    recognition.emit("undo", { final: true });

    expect(calls).toEqual(["start", "final:undo"]);
  });

  it("drops empty callbacks and everything after abort", () => {
    const { recognition, recognizer, calls } = harness();

    recognizer.start();
    recognition.emit("   ", { final: true });
    recognition.emit("", { final: false });
    recognizer.abort();
    recognition.emit("stale final", { final: true });
    recognition.end();

    expect(calls).toEqual(["start", "end"]);
  });

  it("suppresses one repeated final from the same utterance", () => {
    const { recognition, recognizer, calls } = harness();

    recognizer.start();
    recognition.emit("undo", { final: true });
    recognition.emit("undo", { final: true });
    expect(calls).toEqual(["start", "final:undo"]);

    // A partial means new speech, so a genuinely repeated command must pass.
    recognition.emit("undo", { final: false });
    recognition.emit("undo", { final: true });
    expect(calls).toEqual(["start", "final:undo", "partial:undo", "final:undo"]);
  });

  it("discards a final emitted while stop tears the adapter down", () => {
    const recognition = createMockRecognition();
    const originalStop = recognition.stop;
    recognition.stop = () => {
      recognition.emit("stale final", { final: true });
      originalStop();
    };
    const calls: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onfinal: (text) => calls.push(`final:${text}`),
      onend: () => calls.push("end"),
    });

    recognizer.start();
    recognizer.stop();

    expect(calls).toEqual(["start", "end"]);
  });

  it("ignores a final emitted while abort tears the adapter down", () => {
    const recognition = createMockRecognition();
    const originalAbort = recognition.abort;
    recognition.abort = () => {
      originalAbort();
      recognition.emit("stale final", { final: true });
    };
    const calls: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onfinal: (text) => calls.push(`final:${text}`),
      onend: () => calls.push("end"),
    });

    recognizer.start();
    recognizer.abort();

    expect(calls).toEqual(["start", "end"]);
  });

  it("ignores an old start promise after abort and restart", async () => {
    const gates: Array<() => void> = [];
    const adapter: RecognitionAdapter = {
      name: "test",
      available: true,
      start: () =>
        new Promise<void>((resolve) => {
          gates.push(resolve);
        }),
      stop: () => undefined,
      abort: () => undefined,
      onResult: () => () => undefined,
      onError: () => () => undefined,
      onEnd: () => () => undefined,
    };
    const calls: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => adapter,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onend: () => calls.push("end"),
    });

    recognizer.start();
    recognizer.abort();
    recognizer.start();
    expect(gates).toHaveLength(2);

    gates[0]!();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["end"]);

    gates[1]!();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["end", "start"]);
  });

  it("does not report a start from a session stopped while pending", async () => {
    let end: (() => void) | null = null;
    let open!: () => void;
    const adapter: RecognitionAdapter = {
      name: "test",
      available: true,
      start: () =>
        new Promise<void>((resolve) => {
          open = resolve;
        }),
      stop: () => end?.(),
      abort: () => undefined,
      onResult: () => () => undefined,
      onError: () => () => undefined,
      onEnd: (handler) => {
        end = handler;
        return () => undefined;
      },
    };
    const calls: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => adapter,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onend: () => calls.push("end"),
    });

    recognizer.start();
    recognizer.stop();
    open();
    await Promise.resolve();
    await Promise.resolve();

    expect(calls).toEqual(["end"]);
  });

  it("can start again after onend", () => {
    const { recognition, recognizer, calls } = harness();

    recognizer.start();
    recognition.stop();
    recognizer.start();
    recognition.emit("undo", { final: true });
    recognizer.stop();

    expect(recognition.startCount).toBe(2);
    expect(calls).toEqual(["start", "end", "start", "final:undo", "end"]);
  });

  it("does not end a second session when stop emits end and then throws", () => {
    const recognition = createMockRecognition();
    recognition.stop = () => {
      recognition.end();
      throw new Error("stop failed");
    };
    const calls: string[] = [];
    let restarts = 0;
    let recognizer!: CodefieldRecognizer;
    recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onend: () => {
        calls.push("end");
        if (restarts++ === 0) recognizer.start();
      },
    });

    recognizer.start();
    recognizer.stop();

    expect(calls).toEqual(["start", "end", "start"]);
    expect(recognition.startCount).toBe(2);
  });

  it("does not report a start error from a session a host already restarted", () => {
    const recognition = createMockRecognition();
    const originalStart = recognition.start;
    let attempts = 0;
    recognition.start = () => {
      attempts += 1;
      if (attempts === 1) {
        recognition.end();
        throw new Error("start failed");
      }
      originalStart();
    };
    const calls: string[] = [];
    const errors: string[] = [];
    let recognizer!: CodefieldRecognizer;
    recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onerror: (error) => errors.push(error.code),
      onend: () => {
        calls.push("end");
        if (calls.filter((call) => call === "end").length === 1) recognizer.start();
      },
    });

    recognizer.start();

    expect(calls).toEqual(["end", "start"]);
    expect(errors).toEqual([]);
    expect(recognition.startCount).toBe(1);
  });

  it("treats stop and abort as safe while idle", () => {
    const { recognizer, calls } = harness();
    expect(() => recognizer.stop()).not.toThrow();
    expect(() => recognizer.abort()).not.toThrow();
    expect(calls).toEqual([]);
  });

  it("maps a denied microphone to a fatal Codefield error and ends once", () => {
    const { recognition, recognizer, calls, errors } = harness();
    const abort = vi.spyOn(recognition, "abort");

    recognizer.start();
    recognition.fail({
      code: "permission-denied",
      message: "Microphone access was blocked.",
    });
    recognition.end();
    recognition.fail({ code: "no-speech", message: "late" });

    expect(abort).toHaveBeenCalledTimes(1);

    expect(errors).toEqual([
      {
        code: "not-allowed",
        message: "Microphone access was blocked.",
        fatal: true,
      },
    ]);
    expect(calls).toEqual(["start", "end"]);
  });

  it("keeps a non-fatal no-speech event open for the normal restart path", () => {
    const { recognition, recognizer, calls, errors } = harness();

    recognizer.start();
    recognition.fail({ code: "no-speech", message: "No speech was heard." });

    expect(errors).toEqual([
      { code: "no-speech", message: "No speech was heard.", fatal: false },
    ]);
    expect(calls).toEqual(["start"]);

    recognition.stop();
    expect(calls).toEqual(["start", "end"]);
  });

  it("waits for an asynchronous microphone before reporting start", async () => {
    let open!: () => void;
    const adapter: RecognitionAdapter = {
      name: "test",
      available: true,
      start: () =>
        new Promise<void>((resolve) => {
          open = resolve;
        }),
      stop: () => undefined,
      abort: () => undefined,
      onResult: () => () => undefined,
      onError: () => () => undefined,
      onEnd: () => () => undefined,
    };
    const calls: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => adapter,
    }).createRecognizer({ onstart: () => calls.push("start") });

    const pending = recognizer.start();
    expect(calls).toEqual([]);
    open();
    await pending;
    expect(calls).toEqual(["start"]);
  });

  it("settles a rejected start when the engine emits no error", async () => {
    const adapter: RecognitionAdapter = {
      name: "test",
      available: true,
      start: () => Promise.reject(new Error("no capture")),
      stop: () => undefined,
      abort: () => undefined,
      onResult: () => () => undefined,
      onError: () => () => undefined,
      onEnd: () => () => undefined,
    };
    const calls: string[] = [];
    const errors: Array<{ code: string; fatal?: boolean }> = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => adapter,
    }).createRecognizer({
      onstart: () => calls.push("start"),
      onerror: (error) => errors.push(error),
      onend: () => calls.push("end"),
    });

    await recognizer.start();

    expect(errors).toEqual([
      {
        code: "recognition",
        message: "Could not start Lyra speech recognition.",
        fatal: true,
      },
    ]);
    expect(calls).toEqual(["end"]);
  });

  it("survives host callbacks that throw", () => {
    const recognition = createMockRecognition();
    const recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onstart: () => {
        throw new Error("UI failed");
      },
      onfinal: () => {
        throw new Error("UI failed");
      },
      onend: () => {
        throw new Error("UI failed");
      },
    });

    expect(() => recognizer.start()).not.toThrow();
    expect(() => recognition.emit("undo", { final: true })).not.toThrow();
    expect(() => recognition.stop()).not.toThrow();
  });

  it("registers through the public bridge and refuses a missing host", () => {
    const registered: unknown[] = [];
    const scope = {
      CodefieldVoice: {
        schema: 1,
        registerProvider: (provider: unknown) => registered.push(provider),
      },
    };
    const provider = createCodefieldProvider();

    expect(registerCodefieldProvider(scope, provider)).toBe(true);
    expect(registered).toEqual([provider]);
    expect(registerCodefieldProvider({}, provider)).toBe(false);
  });

  it("does not throw when the host rejects registration", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect(
        registerCodefieldProvider(
          {
            CodefieldVoice: {
              registerProvider: () => {
                throw new Error("schema mismatch");
              },
            },
          },
          createCodefieldProvider(),
        ),
      ).toBe(false);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
