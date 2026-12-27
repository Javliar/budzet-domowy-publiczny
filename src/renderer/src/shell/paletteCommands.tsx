import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import ContrastRoundedIcon from '@mui/icons-material/ContrastRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import { TAB, type TabId } from '../navigation';
import type { PaletteAction } from '../ui/CommandPalette';
import { NAV_ITEMS, SETTINGS_SECTIONS, type SettingsSectionId } from './navConfig';

export type PaletteHandlers = {
  /** Przejście do zakładki z paska bocznego (dla TAB.WEALTH: sekcja budżetów, jak w pasku). */
  onNavigate: (tab: TabId) => void;
  onOpenWealthOverview: () => void;
  onOpenSettingsSection: (section: SettingsSectionId) => void;
  onToggleMode: () => void;
};

/** Polecenia wyszukiwarki Ctrl+K: zakładki, Majątek, sekcje Ustawień i przełącznik motywu. */
export function buildPaletteCommands(mode: 'light' | 'dark', handlers: PaletteHandlers): PaletteAction[] {
  return [
    ...NAV_ITEMS.map((item) => ({
      id: `tab-${item.index}`,
      label: item.label,
      group: item.group,
      keywords: item.keywords,
      icon: item.icon,
      run: () => handlers.onNavigate(item.index)
    })),
    {
      id: 'wealth-overview',
      label: 'Majątek',
      group: 'Planowanie',
      keywords: ['aktywa', 'zobowiązania', 'majątek netto'],
      icon: <AccountBalanceWalletOutlinedIcon />,
      run: handlers.onOpenWealthOverview
    },
    ...SETTINGS_SECTIONS.map((section) => ({
      id: `settings-${section.value}`,
      label: `Ustawienia: ${section.label}`,
      group: 'Ustawienia',
      keywords: [...section.keywords],
      icon: <TuneRoundedIcon />,
      run: () => handlers.onOpenSettingsSection(section.value)
    })),
    {
      id: 'toggle-theme',
      label: mode === 'dark' ? 'Włącz motyw jasny' : 'Włącz motyw ciemny',
      group: 'Akcje',
      keywords: ['motyw', 'tryb', 'ciemny', 'jasny'],
      icon: <ContrastRoundedIcon />,
      run: handlers.onToggleMode
    }
  ];
}

/** Tytuł bieżącego ekranu (ukryty nagłówek H1 dla czytników ekranu). */
export function screenTitle(tab: TabId, wealthSection: 'BUDGETS' | 'WEALTH'): string {
  if (tab === TAB.SETTINGS) return 'Ustawienia';
  if (tab === TAB.WEALTH) return wealthSection === 'BUDGETS' ? 'Budżety i cele' : 'Majątek';
  return NAV_ITEMS.find((item) => item.index === tab)?.label ?? 'Budżet Domowy';
}
