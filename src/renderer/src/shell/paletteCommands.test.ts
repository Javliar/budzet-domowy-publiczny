import { describe, expect, it, vi } from 'vitest';
import { TAB } from '../navigation';
import { filterCommands } from '../ui/commandSearch';
import { NAV_ITEMS, SETTINGS_SECTIONS } from './navConfig';
import { buildPaletteCommands, screenTitle } from './paletteCommands';

const handlers = () => ({ onNavigate: vi.fn(), onOpenWealthOverview: vi.fn(), onOpenSettingsSection: vi.fn(), onToggleMode: vi.fn() });

describe('buildPaletteCommands', () => {
  it('zawiera każdą zakładkę, Majątek, każdą sekcję Ustawień i motyw, z unikalnymi id', () => {
    const commands = buildPaletteCommands('light', handlers());
    expect(commands).toHaveLength(NAV_ITEMS.length + 1 + SETTINGS_SECTIONS.length + 1);
    expect(new Set(commands.map((c) => c.id)).size).toBe(commands.length);
  });

  it('uruchamia właściwe akcje', () => {
    const h = handlers();
    const commands = buildPaletteCommands('dark', h);
    filterCommands(commands, 'podatki')[0]!.run();
    expect(h.onNavigate).toHaveBeenCalledWith(TAB.TAX);
    filterCommands(commands, 'backup')[0]!.run();
    expect(h.onOpenSettingsSection).toHaveBeenCalledWith('BACKUP');
    commands.find((c) => c.id === 'wealth-overview')!.run();
    expect(h.onOpenWealthOverview).toHaveBeenCalledOnce();
    const theme = commands.find((c) => c.id === 'toggle-theme')!;
    expect(theme.label).toBe('Włącz motyw jasny');
    theme.run();
    expect(h.onToggleMode).toHaveBeenCalledOnce();
  });
});

describe('screenTitle', () => {
  it('nazywa ekrany jak dotąd', () => {
    expect(screenTitle(TAB.SETTINGS, 'BUDGETS')).toBe('Ustawienia');
    expect(screenTitle(TAB.WEALTH, 'BUDGETS')).toBe('Budżety i cele');
    expect(screenTitle(TAB.WEALTH, 'WEALTH')).toBe('Majątek');
    expect(screenTitle(TAB.PORTFOLIO, 'BUDGETS')).toBe('Portfel Inwestycyjny');
  });
});
