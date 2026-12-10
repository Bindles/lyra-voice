import { describe, expect, it, vi } from "vitest";
import { CommandRegistry, defineCommands } from "../src/commands/registry";
import { DEFAULT_SETTINGS } from "../src/core/settings";
import type { CommandContext, CommandDefinition } from "../src/types";

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return {
    transcript: "",
    state: "idle",
    mode: "hands-free",
    settings: DEFAULT_SETTINGS,
    data: {},
    ...overrides,
  };
}

const run = vi.fn();

const commands: CommandDefinition[] = defineCommands([
  { id: "run", phrases: ["run"], label: "Run", group: "Code", run },
  { id: "runCode", phrases: ["run the code"], label: "Run the code", group: "Code", run, priority: 1 },
  {
    id: "goTo",
    phrases: ["go to line {line:number}"],
    label: "Go to line",
    example: "go to line 12",
    group: "Editor",
    run,
  },
  { id: "gated", phrases: ["secret"], group: "Other", when: () => false, run },
]);

describe("CommandRegistry", () => {
  it("prefers the more specific phrase", () => {
    const registry = new CommandRegistry(commands);
    expect(registry.match("run the code", context())?.command.id).toBe("runCode");
    expect(registry.match("run", context())?.command.id).toBe("run");
  });

  it("extracts slots and reports a score", () => {
    const registry = new CommandRegistry(commands);
    const match = registry.match("go to line twenty two", context());
    expect(match?.command.id).toBe("goTo");
    expect(match?.slots).toEqual({ line: "22" });
    expect(match?.score).toBeGreaterThan(0.8);
  });

  it("returns null for nonsense", () => {
    const registry = new CommandRegistry(commands);
    expect(registry.match("make me a sandwich", context())).toBeNull();
  });

  it("does not build route details for match()", () => {
    const registry = new CommandRegistry(commands);
    const route = vi.spyOn(registry, "route");

    expect(registry.match("run", context())?.command.id).toBe("run");
    expect(route).not.toHaveBeenCalled();
  });

  it("respects when()", () => {
    const registry = new CommandRegistry(commands);
    expect(registry.match("secret", context())).toBeNull();
  });

  it("keeps close runners-up as alternatives", () => {
    const registry = new CommandRegistry([
      { id: "one", phrases: ["do the thing"], run, priority: 5 },
      { id: "two", phrases: ["do the thing"], run },
    ]);
    const match = registry.match("do the thing", context());
    expect(match?.command.id).toBe("one");
    expect(match?.alternatives.map((item) => item.id)).toContain("two");
  });

  it("replaces commands with the same id", () => {
    const registry = new CommandRegistry([{ id: "x", phrases: ["old"], run }]);
    registry.add({ id: "x", phrases: ["new"], run });
    expect(registry.size).toBe(1);
    expect(registry.match("new", context())?.command.id).toBe("x");
  });

  it("removes commands and notifies subscribers", () => {
    const registry = new CommandRegistry(commands);
    const listener = vi.fn();
    const off = registry.subscribe(listener);
    registry.remove(["run", "runCode"]);
    expect(registry.has("run")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    registry.add({ id: "again", phrases: ["again"], run });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("builds hints for the UI", () => {
    const registry = new CommandRegistry(commands);
    const hints = registry.hints();
    const goto = hints.find((hint) => hint.id === "goTo");
    expect(goto?.example).toBe("go to line 12");
    expect(goto?.group).toBe("Editor");
    expect(hints.every((hint) => hint.example.length > 0)).toBe(true);
  });

  it("registers a batch atomically", () => {
    const registry = new CommandRegistry();
    const listener = vi.fn();
    registry.subscribe(listener);
    expect(() =>
      registry.add([
        { id: "fine", phrases: ["fine"], run },
        { id: "bad", phrases: [], run },
      ]),
    ).toThrow(/at least one phrase/);
    expect(registry.has("fine")).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it("gives unlabelled commands a readable label", () => {
    const registry = new CommandRegistry([{ id: "x", phrases: ["jump to {target:word}"], run }]);
    expect(registry.hints()[0]?.label).toBe("jump to …");
  });

  it("understands ordinals in number slots", () => {
    const registry = new CommandRegistry(commands);
    expect(registry.match("go to line fourth", context())?.slots).toEqual({ line: "4" });
  });

  it("rejects invalid definitions", () => {
    expect(() => new CommandRegistry([{ id: "", phrases: ["x"], run }])).toThrow(/non-empty id/);
    expect(() => new CommandRegistry([{ id: "x", phrases: [], run }])).toThrow(/at least one phrase/);
  });
});

describe("CommandRegistry diagnostics", () => {
  it("explains a winner and the command it beat", () => {
    const registry = new CommandRegistry([
      { id: "one", phrases: ["do the thing"], run, priority: 5 },
      { id: "two", phrases: ["do the thing"], run },
    ]);

    const route = registry.route("do the thing", context());

    expect(route.match?.command.id).toBe("one");
    expect(route.explanation).toContain("one won");
    expect(route.candidates.map((candidate) => candidate.id)).toEqual(["one", "two"]);
    expect(route.candidates[0]).toMatchObject({ status: "winner", phrase: "do the thing" });
    expect(route.candidates[1]).toMatchObject({ status: "lower-score" });
    expect(route.candidates[1]?.reason).toMatch(/priority/);
    expect(route.explanation).toContain("on priority");
  });

  it("marks gated, broken and unmatched commands", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const registry = new CommandRegistry([
      { id: "gated", phrases: ["run"], when: () => false, run },
      {
        id: "broken",
        phrases: ["run"],
        when: () => {
          throw new Error("no");
        },
        run,
      },
      { id: "other", phrases: ["clear console"], run },
    ]);

    const route = registry.route("run", context());

    expect(route.match).toBeNull();
    expect(route.candidates.find((candidate) => candidate.id === "gated")?.status).toBe("gated");
    expect(route.candidates.find((candidate) => candidate.id === "broken")?.status).toBe(
      "gate-error",
    );
    expect(route.candidates.find((candidate) => candidate.id === "broken")?.reason).toContain(
      "no",
    );
    expect(route.candidates.find((candidate) => candidate.id === "other")?.status).toBe(
      "unmatched",
    );
    expect(route.explanation).toContain("No command phrase matched");
    expect(route.explanation).toContain("1 gated off");
    expect(route.explanation).toContain("1 with a when() error");
    warn.mockRestore();
  });

  it("explains a score below the threshold", () => {
    const registry = new CommandRegistry([{ id: "run", phrases: ["run"], run }]);
    const route = registry.route("run", context(), 0.99);

    expect(route.match).toBeNull();
    expect(route.candidates[0]).toMatchObject({ id: "run", status: "below-threshold" });
    expect(route.explanation).toBe("No command passed the 0.99 threshold. Best: run at 0.9.");
  });

  it("reports an empty registry", () => {
    const route = new CommandRegistry().route("run", context());
    expect(route.match).toBeNull();
    expect(route.candidates).toEqual([]);
    expect(route.explanation).toBe("No commands are registered.");
  });

  it("reports the registration-order tie-break", () => {
    const registry = new CommandRegistry([
      { id: "first", phrases: ["do the thing"], run },
      { id: "second", phrases: ["do the thing"], run },
    ]);

    const route = registry.route("do the thing", context());

    expect(route.match?.command.id).toBe("first");
    expect(route.candidates[1]).toMatchObject({ id: "second", status: "tie-break" });
    expect(route.candidates[1]?.reason).toContain("registered first");
  });

  it("keeps enough precision when score and threshold look equal", () => {
    const registry = new CommandRegistry([{ id: "run", phrases: ["run"], run }]);
    const route = registry.route("run", context(), 0.90001);

    expect(route.candidates[0]?.reason).toContain("0.90001");
    expect(route.explanation).toContain("0.90001");
  });
});
