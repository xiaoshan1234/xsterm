import type { CommandHistoryEntry } from "../contracts";

export interface RankedCommandHistoryEntry {
  entry: CommandHistoryEntry;
  score: number;
}

export function rankCommandHistoryEntries(
  history: readonly CommandHistoryEntry[],
  query: string,
): readonly RankedCommandHistoryEntry[] {
  const normalizedQuery = normalizeQuery(query);
  if (!normalizedQuery) {
    return history.map((entry) => ({ entry, score: 0 }));
  }

  return history
    .map((entry) => ({
      entry,
      score: scoreCommandMatch(normalizedQuery, normalizeQuery(entry.command)),
    }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      if (right.entry.lastUsedAt !== left.entry.lastUsedAt) {
        return right.entry.lastUsedAt - left.entry.lastUsedAt;
      }
      return right.entry.useCount - left.entry.useCount;
    });
}

function scoreCommandMatch(query: string, command: string): number {
  if (command === query) return 10_000;
  if (command.startsWith(query)) {
    return 9_000 - Math.min(command.length - query.length, 500);
  }

  const tokenIndex = command.split(" ").findIndex((token) => token.startsWith(query));
  if (tokenIndex >= 0) {
    return 8_000 - tokenIndex * 20;
  }

  const substringIndex = command.indexOf(query);
  if (substringIndex >= 0) {
    return 7_000 - substringIndex * 20 - Math.min(command.length - query.length, 500);
  }

  return scoreSubsequence(query, command);
}

function scoreSubsequence(query: string, command: string): number {
  let commandIndex = 0;
  let gaps = 0;

  for (const character of query) {
    const matchIndex = command.indexOf(character, commandIndex);
    if (matchIndex < 0) return 0;
    gaps += matchIndex - commandIndex;
    commandIndex = matchIndex + 1;
  }

  const compactness = Math.max(0, 100 - gaps * 5);
  const lengthPenalty = Math.min(Math.max(0, command.length - query.length), 500);
  return 3_000 + query.length * 25 + compactness - lengthPenalty;
}

function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
