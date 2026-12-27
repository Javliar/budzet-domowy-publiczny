import { normalizeSearchText } from '../features/help/helpSearch';

export type PaletteCommand = {
  id: string;
  label: string;
  group: string;
  keywords?: string[];
};

/**
 * Filtruje polecenia wyszukiwarki Ctrl+K. Każde słowo zapytania musi wystąpić w nazwie,
 * grupie albo słowach kluczowych (bez względu na wielkość liter i polskie znaki).
 * Kolejność: najpierw nazwy zaczynające się od zapytania, potem zawierające je w nazwie,
 * potem pozostałe trafienia; w obrębie poziomu zachowana jest kolejność wejściowa.
 */
export function filterCommands<T extends PaletteCommand>(commands: readonly T[], query: string): T[] {
  const normalizedQuery = normalizeSearchText(query.trim());
  if (!normalizedQuery) return [...commands];
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const ranked: { command: T; rank: number; position: number }[] = [];
  commands.forEach((command, position) => {
    const label = normalizeSearchText(command.label);
    const haystack = [label, normalizeSearchText(command.group), ...(command.keywords ?? []).map(normalizeSearchText)].join(' ');
    if (!tokens.every((token) => haystack.includes(token))) return;
    const rank = label.startsWith(normalizedQuery) ? 0 : label.includes(normalizedQuery) ? 1 : 2;
    ranked.push({ command, rank, position });
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.position - b.position).map((entry) => entry.command);
}
