import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CODEFIELD_PROVIDER_ID,
  createCodefieldProvider,
} from "../src/integrations/codefield";
import { createMockRecognition } from "../src/testing/mock";
import { LYRA_VERSION } from "../src/version";

const source = readFileSync(
  new URL("../src/integrations/codefield.ts", import.meta.url),
  "utf8",
);

function importsOf(file: string): string[] {
  // Re-exports and side-effect imports also count as module edges.
  return [
    ...file.matchAll(/\bfrom\s+["']([^"']+)["']/g),
    ...file.matchAll(/\bimport\s+["']([^"']+)["']/g),
  ].map((match) => match[1]!);
}

describe("Codefield boundary", () => {
  it("imports only the recognition primitives it needs", () => {
    expect(new Set(importsOf(source))).toEqual(
      new Set(["../input/whisper", "../types", "../version"]),
    );
    expect(source).not.toMatch(/\bimport\s*\(/);
    expect(source).not.toMatch(/\brequire\s*\(/);
  });

  it("cannot route commands, touch the editor, or open audio directly", () => {
    for (const forbidden of [
      "createVoice(",
      "createVoiceCoder",
      "CommandRegistry",
      "dispatchCommand",
      "commandPlan",
      "parseCommand",
      "executeCommand",
      "workspace-editor",
      "voice-commands",
      "document.",
      "localStorage",
      "indexedDB",
      "getUserMedia",
      "AudioContext",
      "eval(",
      "new Function",
      "fetch(",
    ]) {
      expect(source, `provider source must not contain ${forbidden}`).not.toContain(
        forbidden,
      );
    }
  });

  it("publishes exactly the recognition-only provider surface", () => {
    const provider = createCodefieldProvider({ createRecognition: createMockRecognition });
    const recognizer = provider.createRecognizer();

    expect(Object.keys(provider).sort()).toEqual([
      "createRecognizer",
      "id",
      "label",
      "priority",
      "privacy",
      "schema",
      "transport",
      "version",
    ]);
    expect(Object.keys(recognizer).sort()).toEqual(["abort", "start", "stop"]);
    expect(provider.id).toBe(CODEFIELD_PROVIDER_ID);
    expect(provider.version).toBe(LYRA_VERSION);
    expect(provider.schema).toBe(1);
  });

  it("forwards command-shaped speech as text without changing it", () => {
    const recognition = createMockRecognition();
    const finals: string[] = [];
    const recognizer = createCodefieldProvider({
      createRecognition: () => recognition,
    }).createRecognizer({
      onfinal: (text) => finals.push(text),
    });

    recognizer.start();
    const commands = [
      "variable count equals 3",
      "insert const answer = 42",
      "replace selection with done",
      "delete selection",
      "confirm",
      "cancel",
      "run code",
      "open file demo",
      "stop listening",
    ];
    for (const command of commands) {
      recognition.emit(command, { final: true });
    }

    expect(finals).toEqual(commands);
  });
});
