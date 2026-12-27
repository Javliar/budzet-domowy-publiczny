import type { ReactNode } from 'react';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined';
import { TAB, type TabId } from '../navigation';

export const SIDEBAR_WIDTH = 240;
/** Szerokość zwiniętego paska (same ikony z podpowiedzią). */
export const SIDEBAR_COLLAPSED_WIDTH = 72;

export type NavItem = { index: TabId; group: string; label: string; icon: ReactNode; keywords: string[] };

/** Kolejność pozycji odpowiada skrótom Alt+1..9. */
export const NAV_ITEMS: NavItem[] = [
  { index: TAB.DASHBOARD, group: 'Codziennie', label: 'Dashboard', icon: <DashboardOutlinedIcon />, keywords: ['pulpit', 'start', 'podsumowanie'] },
  { index: TAB.ACCOUNTS, group: 'Codziennie', label: 'Konta i transakcje', icon: <AccountBalanceOutlinedIcon />, keywords: ['rachunki', 'import', 'wyciąg', 'bank'] },
  { index: TAB.PLANNER, group: 'Codziennie', label: 'Planer', icon: <EventNoteOutlinedIcon />, keywords: ['kalendarz', 'płatności', 'terminy'] },
  { index: TAB.PORTFOLIO, group: 'Inwestycje', label: 'Portfel Inwestycyjny', icon: <ShowChartIcon />, keywords: ['akcje', 'etf', 'xtb', 'maklerski'] },
  { index: TAB.SAVINGS, group: 'Inwestycje', label: 'Oszczędzanie', icon: <SavingsOutlinedIcon />, keywords: ['obligacje', 'lokaty', 'ppk', 'depozyty'] },
  { index: TAB.WEALTH, group: 'Planowanie', label: 'Plan finansowy i majątek', icon: <AccountBalanceWalletOutlinedIcon />, keywords: ['budżet', 'cele', 'majątek netto'] },
  { index: TAB.REPORTS, group: 'Planowanie', label: 'Raporty', icon: <AssessmentOutlinedIcon />, keywords: ['wykresy', 'kategorie', 'eksport'] },
  { index: TAB.TAX, group: 'Planowanie', label: 'Podatki i finansowanie', icon: <ReceiptLongOutlinedIcon />, keywords: ['pit', 'pit-38', 'podatek', 'finansowanie'] },
  { index: TAB.LOANS, group: 'Planowanie', label: 'Kredyty', icon: <HomeWorkOutlinedIcon />, keywords: ['kredyt', 'hipoteka', 'nadpłata', 'rata', 'harmonogram'] },
  { index: TAB.HELP, group: 'Wsparcie', label: 'Pomoc', icon: <HelpOutlineOutlinedIcon />, keywords: ['instrukcja', 'faq'] },
];

export const SETTINGS_SECTIONS = [
  { value: 'SYSTEM', label: 'Profile', description: 'Profile, hasło, aktualizacje', keywords: ['profil', 'hasło', 'aktualizacja'] },
  { value: 'QUALITY', label: 'Jakość danych', description: 'Duplikaty, braki, błędy', keywords: ['duplikaty', 'błędy'] },
  { value: 'ACCOUNTS', label: 'Konta', description: 'Rachunki bankowe, karty i maklerskie', keywords: ['rachunki', 'banki', 'xtb', 'maklerski'] },
  { value: 'HOUSEHOLD', label: 'Domownicy', description: 'Osoby i właściciele kont', keywords: ['osoby', 'rodzina', 'właściciel', 'gospodarstwo'] },
  { value: 'CATEGORIES', label: 'Kategorie i reguły', description: 'Automatyczna kategoryzacja', keywords: ['kategoryzacja', 'reguły'] },
  { value: 'DASHBOARD', label: 'Preferencje', description: 'Dashboard i centrum uwagi', keywords: ['wygląd', 'dashboard'] },
  { value: 'BACKUP', label: 'Backup i dane', description: 'Kopie, eksport, baza', keywords: ['kopia zapasowa', 'eksport', 'baza'] },
  { value: 'RESET', label: 'Reset', description: 'Usuwanie danych', keywords: ['usuń dane'] },
  { value: 'ABOUT', label: 'O programie', description: 'Wersja i licencje', keywords: ['wersja', 'licencja'] }
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['value'];
