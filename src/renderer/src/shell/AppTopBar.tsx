import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { sand } from '../theme';
import { BrandMark } from '../ui/layout';
import { UndoButton } from './UndoButton';

type ThemeToggleProps = { mode: 'light' | 'dark'; onToggleMode: () => void };

type DesktopTopBarProps = ThemeToggleProps & {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onOpenSearch: () => void;
  settingsActive: boolean;
  onOpenSettings: () => void;
};

const squareButtonSx = { border: 1, borderColor: 'divider', width: 38, height: 38 } as const;

/** Górny pasek na szerokim ekranie: historia zakładek, wyszukiwarka, motyw, Ustawienia. */
export function DesktopTopBar({ mode, onToggleMode, canBack, canForward, onBack, onForward, onOpenSearch, settingsActive, onOpenSettings }: DesktopTopBarProps): JSX.Element {
  const themeLabel = mode === 'dark' ? 'Włącz tryb jasny' : 'Włącz tryb ciemny';
  return (
    <Box component="header" data-tour="topbar" sx={{ position: 'sticky', top: 0, zIndex: (t) => t.zIndex.appBar, minHeight: 64, px: 3, display: 'flex', alignItems: 'center', gap: 1, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Tooltip title="Wstecz"><span><IconButton aria-label="Wstecz" disabled={!canBack} onClick={onBack} sx={squareButtonSx}><ChevronLeftRoundedIcon /></IconButton></span></Tooltip>
      <Tooltip title="Dalej"><span><IconButton aria-label="Dalej" disabled={!canForward} onClick={onForward} sx={squareButtonSx}><ChevronRightRoundedIcon /></IconButton></span></Tooltip>
      <Box sx={{ flexGrow: 1, display: 'flex', justifyContent: 'center', px: 2 }}>
        <Button
          onClick={onOpenSearch}
          aria-label="Szukaj (Ctrl+K)"
          data-tour="search"
          aria-keyshortcuts="Control+K"
          startIcon={<SearchRoundedIcon fontSize="small" />}
          sx={{ width: '100%', maxWidth: 420, justifyContent: 'flex-start', color: 'text.secondary', fontWeight: 500, border: 1, borderColor: 'divider', bgcolor: sand[mode].background.surfaceMuted, '&:hover': { bgcolor: sand[mode].background.surfaceMuted, borderColor: 'primary.main' } }}
        >
          <Box component="span" sx={{ flexGrow: 1, textAlign: 'left' }}>Szukaj…</Box>
          <Box component="kbd" sx={{ fontFamily: 'inherit', fontSize: 11.5, border: 1, borderColor: 'divider', borderRadius: 1, px: 0.75 }}>Ctrl K</Box>
        </Button>
      </Box>
      <UndoButton sx={squareButtonSx} />
      <Tooltip title={themeLabel}><IconButton aria-label={themeLabel} data-tour="theme" onClick={onToggleMode} sx={squareButtonSx}>{mode === 'dark' ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}</IconButton></Tooltip>
      <Tooltip title="Ustawienia"><IconButton aria-label="Ustawienia" data-tour="settings" onClick={onOpenSettings} sx={{ ...squareButtonSx, borderColor: settingsActive ? 'primary.main' : 'divider', color: settingsActive ? 'primary.main' : 'inherit' }}><SettingsOutlinedIcon fontSize="small" /></IconButton></Tooltip>
    </Box>
  );
}

type MobileTopBarProps = ThemeToggleProps & { onOpenMenu: () => void; onOpenSearch: () => void };

/** Pasek na wąskim ekranie: menu nawigacji, wyszukiwarka, motyw. */
export function MobileTopBar({ mode, onToggleMode, onOpenMenu, onOpenSearch }: MobileTopBarProps): JSX.Element {
  return (
    <AppBar data-tour="topbar" position="fixed" color="default" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider', zIndex: (t) => t.zIndex.drawer + 1, backdropFilter: 'blur(10px)' }}>
      <Toolbar variant="dense">
        <IconButton edge="start" onClick={onOpenMenu} sx={{ mr: 1 }} aria-label="Otwórz menu nawigacji" data-tour="menu">
          <MenuIcon />
        </IconButton>
        <Box sx={{ mr: 1 }}><BrandMark size={26} /></Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, flexGrow: 1 }}>
        </Typography>
        <IconButton size="small" data-tour="search" onClick={onOpenSearch} aria-label="Szukaj" sx={{ mr: 0.5 }}>
          <SearchRoundedIcon fontSize="small" />
        </IconButton>
        <IconButton size="small" data-tour="theme" onClick={onToggleMode} aria-label={mode === 'dark' ? 'Włącz tryb jasny' : 'Włącz tryb ciemny'}>
          {mode === 'dark' ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
        </IconButton>
      </Toolbar>
    </AppBar>
  );
}
