export function buildHistoryInputReplacement(currentText: string, command: string): string {
  return `${"\x7f".repeat(Array.from(currentText).length)}${command}`;
}
