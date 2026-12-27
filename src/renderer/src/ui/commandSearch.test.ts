import { describe, expect, it } from 'vitest';
import { filterCommands, type PaletteCommand } from './commandSearch';

const commands: PaletteCommand[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Codziennie' },
  { id: 'accounts', label: 'Konta i transakcje', group: 'Codziennie', keywords: ['import', 'wyciąg'] },
  { id: 'savings', label: 'Oszczędzanie', group: 'Inwestycje', keywords: ['obligacje', 'lokaty'] },
  { id: 'settings-accounts', label: 'Ustawienia: Konta', group: 'Ustawienia' },
  { id: 'tax', label: 'Podatki i finansowanie', group: 'Planowanie', keywords: ['PIT-38'] }
];

describe('filterCommands', () => {
  it('zwraca wszystko dla pustego zapytania', () => {
    expect(filterCommands(commands, '   ').map((c) => c.id)).toEqual(commands.map((c) => c.id));
  });

  it('ignoruje wielkość liter i polskie znaki', () => {
    expect(filterCommands(commands, 'oszczedz').map((c) => c.id)).toEqual(['savings']);
    expect(filterCommands(commands, 'WYCIAG').map((c) => c.id)).toEqual(['accounts']);
  });

  it('wymaga wszystkich słów zapytania', () => {
    expect(filterCommands(commands, 'ustawienia konta').map((c) => c.id)).toEqual(['settings-accounts']);
  });

  it('stawia na początku nazwy zaczynające się od zapytania', () => {
    expect(filterCommands(commands, 'konta').map((c) => c.id)).toEqual(['accounts', 'settings-accounts']);
  });

  it('przeszukuje słowa kluczowe', () => {
    expect(filterCommands(commands, 'pit').map((c) => c.id)).toEqual(['tax']);
  });
});
