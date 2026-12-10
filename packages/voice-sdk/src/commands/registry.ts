import type {
  CommandAlternative,
  CommandCandidate,
  CommandCandidateStatus,
  CommandContext,
  CommandDefinition,
  CommandHint,
} from "../types";
import { compilePhrase, matchPhrase, type CompiledPhrase } from "./phrase";

export interface CommandMatch {
  command: CommandDefinition;
  phrase: string;
  slots: Record<string, string>;
  score: number;
  alternatives: CommandAlternative[];
}

/** A routing decision with every command it considered. */
export interface CommandRoute {
  match: CommandMatch | null;
  /** Winning command first, then scored runners-up, then skipped commands. */
  candidates: CommandCandidate[];
  threshold: number;
  explanation: string;
}

interface Entry {
  command: CommandDefinition;
  phrases: CompiledPhrase[];
}

interface ScoredCommand {
  entry: Entry;
  phrase: string;
  slots: Record<string, string>;
  score: number;
  phraseScore: number;
}

interface Decision {
  match: CommandMatch | null;
  winner: ScoredCommand | null;
  ranked: ScoredCommand[];
  skipped: CommandCandidate[];
  threshold: number;
}

const DEFAULT_THRESHOLD = 0.72;

/**
 * Holds commands, compiles their templates, and routes an utterance to the best one.
 *
 * Adding a command with an existing id replaces it, which is how apps override the
 * built-in editor shortcuts without forking anything.
 */
export class CommandRegistry {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(definitions: CommandDefinition[] = []) {
    for (const definition of definitions) this.add(definition);
  }

  get size(): number {
    return this.entries.size;
  }

  /** Changes whenever commands are added or removed — handy for `useSyncExternalStore`. */
  getVersion(): number {
    return this.version;
  }

  add(definition: CommandDefinition | CommandDefinition[]): void {
    const list = Array.isArray(definition) ? definition : [definition];
    // Compile everything first: a bad definition should not leave half a batch
    // registered without a change notification.
    const entries: Entry[] = [];
    for (const command of list) {
      this.validate(command);
      entries.push({ command, phrases: command.phrases.map((phrase) => compilePhrase(phrase)) });
    }
    for (const entry of entries) this.entries.set(entry.command.id, entry);
    this.changed();
  }

  remove(id: string | string[]): void {
    const ids = Array.isArray(id) ? id : [id];
    let changed = false;
    for (const commandId of ids) changed = this.entries.delete(commandId) || changed;
    if (changed) this.changed();
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  get(id: string): CommandDefinition | undefined {
    return this.entries.get(id)?.command;
  }

  all(): CommandDefinition[] {
    return [...this.entries.values()].map((entry) => entry.command);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Everything the UI needs to render a "what can I say" list. */
  hints(): CommandHint[] {
    return this.all()
      .filter((command) => command.phrases.length > 0)
      .map((command) => ({
        id: command.id,
        label: command.label ?? command.phrases[0]!.replace(/\{[^}]*\}/g, "…"),
        description: command.description,
        group: command.group ?? "General",
        example: command.example ?? command.phrases[0]!.replace(/\{([^}:?]+)(?::[^}]+)?\??\}/g, "…"),
        phrases: command.phrases,
      }))
      .sort((left, right) => left.group.localeCompare(right.group) || left.label.localeCompare(right.label));
  }

  /**
   * Return the best command for `text`, or `null` when nothing is confident enough.
   * `alternatives` lists close runners-up so the UI can offer a correction.
   */
  match(text: string, context: CommandContext, threshold = DEFAULT_THRESHOLD): CommandMatch | null {
    return this.decide(text, context, threshold, false).match;
  }

  /**
   * The same decision as `match()`, plus every candidate and a readable reason.
   * The debug panel uses this. Production routing calls `match()`, which skips
   * the candidate strings.
   */
  route(text: string, context: CommandContext, threshold = DEFAULT_THRESHOLD): CommandRoute {
    const decision = this.decide(text, context, threshold, true);
    const { match, winner, ranked, skipped } = decision;

    const candidates: CommandCandidate[] = ranked.map((item) => {
      const status = candidateStatus(item, winner, threshold);
      return {
        id: item.entry.command.id,
        label: item.entry.command.label ?? item.entry.command.id,
        phrase: item.phrase,
        slots: item.slots,
        score: round(item.score),
        phraseScore: round(item.phraseScore),
        priority: item.entry.command.priority ?? 0,
        status,
        reason: candidateReason(item, winner, threshold, status),
      };
    });

    skipped.sort((left, right) => left.id.localeCompare(right.id));
    candidates.push(...skipped);

    return {
      match,
      candidates,
      threshold,
      explanation: explainRoute(ranked, winner, threshold, skipped, this.entries.size),
    };
  }

  /**
   * One matching core for both APIs. `diagnostics` keeps the skipped candidates
   * and their reasons for the debug route; the production path leaves them out.
   */
  private decide(
    text: string,
    context: CommandContext,
    threshold: number,
    diagnostics: boolean,
  ): Decision {
    const skipped: CommandCandidate[] = [];
    const scored: ScoredCommand[] = [];

    for (const entry of this.entries.values()) {
      const command = entry.command;
      const priority = command.priority ?? 0;
      const base = { id: command.id, label: command.label ?? command.id, priority };

      if (command.when) {
        try {
          if (!command.when(context)) {
            if (diagnostics) {
              skipped.push({
                ...base,
                score: 0,
                status: "gated",
                reason: "Skipped: when() returned false.",
              });
            }
            continue;
          }
        } catch (error) {
          console.warn(`[lyra] when() for command "${command.id}" threw`, error);
          if (diagnostics) {
            const detail = (error instanceof Error ? error.message : String(error)).trim();
            const reason = detail
              ? `Skipped: when() threw: ${
                  detail.length > 160 ? `${detail.slice(0, 157)}…` : detail
                }`
              : "Skipped: when() threw.";
            skipped.push({
              ...base,
              score: 0,
              status: "gate-error",
              reason,
            });
          }
          continue;
        }
      }

      let best: { phrase: string; slots: Record<string, string>; score: number } | null = null;
      for (const phrase of entry.phrases) {
        const match = matchPhrase(text, phrase);
        if (!match) continue;
        if (!best || match.score > best.score) {
          best = { phrase: phrase.source, slots: match.slots, score: match.score };
        }
      }

      if (!best) {
        if (diagnostics) {
          skipped.push({
            ...base,
            score: 0,
            status: "unmatched",
            reason: "No phrase matched.",
          });
        }
        continue;
      }

      scored.push({
        entry,
        phrase: best.phrase,
        slots: best.slots,
        phraseScore: best.score,
        score: Math.min(1, best.score + priority * 0.001),
      });
    }

    const ranked = scored.sort(
      (left, right) =>
        right.score - left.score ||
        (right.entry.command.priority ?? 0) - (left.entry.command.priority ?? 0) ||
        right.phrase.length - left.phrase.length,
    );
    const leader = ranked[0];
    const winner = leader && leader.score >= threshold ? leader : null;

    const match: CommandMatch | null = winner
      ? {
          command: winner.entry.command,
          phrase: winner.phrase,
          slots: winner.slots,
          score: round(winner.score),
          alternatives: ranked
            .slice(1, 4)
            .filter((item) => item.score >= threshold - 0.12)
            .map((item) => ({
              id: item.entry.command.id,
              score: round(item.score),
              phrase: item.phrase,
            })),
        }
      : null;

    return { match, winner, ranked, skipped, threshold };
  }

  private validate(command: CommandDefinition): void {
    if (!command || typeof command.id !== "string" || !command.id.trim()) {
      throw new Error("[lyra] every command needs a non-empty id");
    }
    if (!Array.isArray(command.phrases) || command.phrases.length === 0) {
      throw new Error(`[lyra] command "${command.id}" needs at least one phrase`);
    }
    if (typeof command.run !== "function") {
      throw new Error(`[lyra] command "${command.id}" needs a run() function`);
    }
  }

  private changed(): void {
    this.version += 1;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Notifications are best effort.
      }
    }
  }
}

function candidateStatus(
  item: ScoredCommand,
  winner: ScoredCommand | null,
  threshold: number,
): CommandCandidateStatus {
  if (!winner) return "below-threshold";
  if (item === winner) return "winner";
  if (item.score < threshold) return "below-threshold";
  if (Math.abs(item.score - winner.score) < 1e-9) return "tie-break";
  return "lower-score";
}

function candidateReason(
  item: ScoredCommand,
  winner: ScoredCommand | null,
  threshold: number,
  status: CommandCandidateStatus,
): string {
  const score = formatScore(item.score);
  switch (status) {
    case "winner":
      return `Won at ${score}.`;
    case "below-threshold": {
      const tight = formatScore(item.score) === formatScore(threshold);
      const scoreText = tight ? String(Number(item.score.toFixed(6))) : score;
      const thresholdText = tight
        ? String(Number(threshold.toFixed(6)))
        : formatScore(threshold);
      return `Score ${scoreText} is below the ${thresholdText} threshold.`;
    }
    case "lower-score": {
      const winnerId = winner!.entry.command.id;
      const winnerPriority = winner!.entry.command.priority ?? 0;
      if (item.phraseScore > winner!.phraseScore) {
        return `Phrase ${formatScore(item.phraseScore)} beat ${winnerId} at ${formatScore(
          winner!.phraseScore,
        )}, but ${winnerId} won on priority ${winnerPriority}.`;
      }
      if (
        Math.abs(item.phraseScore - winner!.phraseScore) < 1e-9 &&
        (item.entry.command.priority ?? 0) !== winnerPriority
      ) {
        return `Tied on the phrase at ${formatScore(item.phraseScore)}; ${winnerId} won on priority ${winnerPriority}.`;
      }
      return `Score ${score} is lower than ${winnerId} at ${formatScore(winner!.score)}.`;
    }
    case "tie-break": {
      const winnerId = winner!.entry.command.id;
      const priority = item.entry.command.priority ?? 0;
      const winnerPriority = winner!.entry.command.priority ?? 0;
      if (priority !== winnerPriority) return `Tied at ${score}; lower priority than ${winnerId}.`;
      if (item.phrase.length !== winner!.phrase.length) {
        return `Tied at ${score}; shorter phrase than ${winnerId}.`;
      }
      return `Tied at ${score}; ${winnerId} was registered first.`;
    }
    case "gated":
      return "Skipped: when() returned false.";
    case "gate-error":
      return "Skipped: when() threw.";
    case "unmatched":
      return "No phrase matched.";
  }
}

function explainRoute(
  ranked: ScoredCommand[],
  winner: ScoredCommand | null,
  threshold: number,
  skipped: CommandCandidate[],
  total: number,
): string {
  if (total === 0) return "No commands are registered.";
  if (winner) {
    const others = ranked.length - 1;
    const runnerUp = ranked[1];
    const priorityWon = Boolean(
      runnerUp &&
        (runnerUp.phraseScore > winner.phraseScore ||
          (Math.abs(runnerUp.phraseScore - winner.phraseScore) < 1e-9 &&
            (runnerUp.entry.command.priority ?? 0) !==
              (winner.entry.command.priority ?? 0))),
    );
    const win = `${winner.entry.command.id} won at ${formatScore(winner.score)}${
      priorityWon ? " on priority" : ""
    }`;
    if (!others) return `${win}.`;
    return `${win}; ${others} other command${others === 1 ? " was" : "s were"} scored.`;
  }

  if (ranked.length) {
    const best = ranked[0]!;
    const tight = formatScore(best.score) === formatScore(threshold);
    const thresholdText = tight
      ? String(Number(threshold.toFixed(6)))
      : formatScore(threshold);
    return `No command passed the ${thresholdText} threshold. Best: ${
      best.entry.command.id
    } at ${formatScore(best.score)}.`;
  }

  const gated = skipped.filter((candidate) => candidate.status === "gated").length;
  const errors = skipped.filter((candidate) => candidate.status === "gate-error").length;
  const unmatched = skipped.filter((candidate) => candidate.status === "unmatched").length;
  if (gated || errors) {
    const parts: string[] = [];
    if (gated) parts.push(`${gated} gated off`);
    if (errors) parts.push(`${errors} with a when() error`);
    const blocked = parts.join(" and ");
    return unmatched
      ? `No command phrase matched; ${blocked}.`
      : `No command could run: ${blocked}.`;
  }
  return "No command phrase matched.";
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function formatScore(value: number): string {
  return String(round(value));
}

/** Identity helper that gives editors autocomplete for command definitions. */
export function defineCommands(commands: CommandDefinition[]): CommandDefinition[] {
  return commands;
}
