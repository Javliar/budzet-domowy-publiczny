import { Fragment, useEffect, useRef, useState } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import KeyboardDoubleArrowLeftRoundedIcon from '@mui/icons-material/KeyboardDoubleArrowLeftRounded';
import KeyboardDoubleArrowRightRoundedIcon from '@mui/icons-material/KeyboardDoubleArrowRightRounded';
import { sand } from '../theme';
import { BrandMark } from '../ui/layout';
import { RefreshIssueList, RefreshIssuesTip } from '../ui/RefreshIssues';
import type { StartupRefreshState } from './startupRefresh';
import type { TabId } from '../navigation';
import { NAV_ITEMS, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from './navConfig';

export type SidebarProfile = { id: string; name: string; isActive: boolean };

type AppSidebarProps = {
  mode: 'light' | 'dark';
  tab: TabId;
  onNavigate: (tab: TabId) => void;
  startupRefresh: StartupRefreshState;
  refreshDisabled: boolean;
  onRefresh: () => void;
  profiles: readonly SidebarProfile[];
  switchingProfile: boolean;
  onSwitchProfile: (id: string) => void;
  onOpenSettings: () => void;
  onToggleMode: () => void;
  /** Pasek zwinięty do ikon (tylko na szerokim ekranie; w szufladzie zawsze pełny). */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

/** Pasek boczny: marka, nawigacja w grupach, stan odświeżania danych i menu profilu. */
export function AppSidebar({ mode, tab, onNavigate, startupRefresh, refreshDisabled, onRefresh, profiles, switchingProfile, onSwitchProfile, onOpenSettings, onToggleMode, collapsed = false, onToggleCollapsed }: AppSidebarProps): JSX.Element {
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<HTMLElement | null>(null);
  // Przycisk zwijania jest w innym miejscu w każdym trybie — po przełączeniu przenosimy na niego fokus, żeby klawiatura go nie gubiła.
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const toggledByUser = useRef(false);
  useEffect(() => { if (toggledByUser.current) { toggledByUser.current = false; toggleRef.current?.focus(); } }, [collapsed]);
  const toggleCollapsed = onToggleCollapsed ? () => { toggledByUser.current = true; onToggleCollapsed(); } : undefined;
  const activeProfile = profiles.find((profile) => profile.isActive) ?? null;
  const activeProfileInitials = (activeProfile?.name ?? 'Profil').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

  const profileMenu = (
    <Menu anchorEl={profileMenuAnchor} open={Boolean(profileMenuAnchor)} onClose={() => setProfileMenuAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: collapsed ? 'left' : 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: collapsed ? 'left' : 'right' }}>
      {profiles.map((profile) => <MenuItem key={profile.id} selected={profile.isActive} disabled={profile.isActive || switchingProfile} onClick={() => { onSwitchProfile(profile.id); setProfileMenuAnchor(null); }}>{profile.name}{profile.isActive ? ' · aktywny' : ''}</MenuItem>)}
      <Divider />
      <MenuItem onClick={() => { onOpenSettings(); setProfileMenuAnchor(null); }}>Ustawienia</MenuItem>
      <MenuItem onClick={onToggleMode}><Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>{mode === 'dark' ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}{mode === 'dark' ? 'Włącz motyw jasny' : 'Włącz motyw ciemny'}</Box></MenuItem>
    </Menu>
  );
  return (
    <Box
      sx={{
        width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH,
        transition: 'width 180ms ease',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: sand[mode].background.sidebar,
        borderRight: 1,
        borderColor: 'divider',
        boxShadow: 'none'
      }}
    >
      <Box sx={{ px: collapsed ? 0 : 2, py: 2, display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start', gap: 1.25 }}>
        <BrandMark size={30} />
        {!collapsed && <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, letterSpacing: 0, fontSize: 15, lineHeight: 1.1 }}>Budżet Domowy</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11.5 }}>Finanse osobiste</Typography>
        </Box>}
      </Box>
      <Divider sx={{ opacity: 0.5 }} />
      <List component="nav" aria-label="Nawigacja główna" data-tour="nav" sx={{ px: 1.25, py: 1.25, flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
        {NAV_ITEMS.map((item, position) => (
          <Fragment key={item.index}>
          {item.group !== NAV_ITEMS[position - 1]?.group && collapsed && position > 0 && <Divider component="li" sx={{ my: 1, mx: 1.5, opacity: 0.6 }} />}
          {item.group !== NAV_ITEMS[position - 1]?.group && !collapsed && (
            <Typography component="li" variant="overline" sx={{ listStyle: 'none', display: 'block', px: 1.5, pt: position === 0 ? 0.5 : 2, pb: 0.5, color: 'text.secondary', fontSize: 10.5 }}>{item.group}</Typography>
          )}
          <ListItem disablePadding sx={{ mb: 0.25 }}>
            <Tooltip title={collapsed ? item.label : ''} placement="right" disableInteractive>
            <ListItemButton
              selected={tab === item.index}
              data-tour={`nav-${item.index}`}
              onClick={() => onNavigate(item.index)}
              aria-label={collapsed ? item.label : undefined}
              sx={{
                justifyContent: collapsed ? 'center' : 'flex-start',
                borderRadius: '10px',
                minHeight: 40,
                py: 0.5,
                px: 1.5,
                color: 'text.secondary',
                transition: 'background-color 160ms ease, color 160ms ease, transform 160ms ease, box-shadow 160ms ease',
                '&.Mui-selected': {
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  boxShadow: mode === 'dark' ? 'none' : '0 8px 20px rgba(29, 118, 86, 0.18)',
                  '& .MuiListItemIcon-root': { color: 'inherit' },
                  '&:hover': { bgcolor: 'primary.dark' },
                },
                '&:hover:not(.Mui-selected)': {
                  bgcolor: sand[mode].background.surfaceMuted,
                  color: 'text.primary',
                  transform: 'translateX(2px)'
                },
                '@media (prefers-reduced-motion: reduce)': { '&:hover:not(.Mui-selected)': { transform: 'none' } }
              }}
            >
              <ListItemIcon sx={{ minWidth: collapsed ? 0 : 28, color: tab === item.index ? 'inherit' : 'text.secondary', '& svg': { fontSize: collapsed ? 20 : 18 } }}>
                {item.icon}
              </ListItemIcon>
              {!collapsed && <ListItemText
                primary={item.label}
                primaryTypographyProps={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, sx: { overflowWrap: 'break-word' } }}
              />}
            </ListItemButton>
            </Tooltip>
          </ListItem>
          </Fragment>
        ))}
      </List>
      <Divider sx={{ opacity: 0.5 }} />
      {collapsed ? (
        <Stack alignItems="center" spacing={0.75} sx={{ py: 1.2 }} data-sidebar-collapsed>
          <Tooltip title={startupRefresh.status === 'running' ? `${startupRefresh.label} ${startupRefresh.progress}%` : startupRefresh.status === 'partial' ? <><Typography sx={{ fontSize: 13, fontWeight: 650, mb: 0.75 }}>Odświeżono częściowo. Kliknij, aby spróbować ponownie.</Typography><RefreshIssueList issues={startupRefresh.issues} /></> : 'Odśwież wszystko'} placement="right" componentsProps={{ tooltip: { sx: { maxWidth: 400, ...(startupRefresh.status === 'partial' && { bgcolor: '#2b302e' }) } } }}><span><IconButton size="small" color={startupRefresh.status === 'partial' ? 'warning' : 'primary'} disabled={refreshDisabled || startupRefresh.status === 'running'} onClick={onRefresh} aria-label="Odśwież wszystkie dane" data-tour="refresh">{startupRefresh.status === 'running' ? <CircularProgress size={16} thickness={5} color="inherit" /> : <SyncRoundedIcon sx={{ fontSize: 18 }} />}</IconButton></span></Tooltip>
          <Tooltip title={`${activeProfile?.name ?? 'Profil użytkownika'} — menu profilu`} placement="right"><IconButton aria-label="Menu profilu" data-tour="profile-menu" onClick={(event) => setProfileMenuAnchor(event.currentTarget)} sx={{ p: 0.25 }}><Avatar sx={{ width: 32, height: 32, fontSize: 11, bgcolor: mode === 'dark' ? '#6B5343' : '#F0C9A8', color: mode === 'dark' ? '#F7E6D5' : '#5A3B2A' }}>{activeProfileInitials}</Avatar></IconButton></Tooltip>
          {onToggleCollapsed && <Tooltip title="Rozwiń pasek boczny" placement="right"><IconButton size="small" ref={toggleRef} aria-label="Rozwiń pasek boczny" aria-expanded={false} data-sidebar-toggle data-tour="sidebar-toggle" onClick={toggleCollapsed}><KeyboardDoubleArrowRightRoundedIcon fontSize="small" /></IconButton></Tooltip>}
          {profileMenu}
        </Stack>
      ) : (
      <Box sx={{ px: 2, py: 1.2 }}>
        <Stack spacing={1.25}>
          <Box>
          <Stack direction="row" alignItems="center" spacing={0.75} sx={{ color: startupRefresh.status === 'partial' ? 'warning.main' : startupRefresh.status === 'running' ? 'primary.main' : 'text.secondary' }}>
            {startupRefresh.status === 'running'
              ? <CircularProgress size={14} thickness={5} color="inherit" />
              : startupRefresh.status === 'success' || (startupRefresh.status === 'idle' && startupRefresh.completedAt)
                ? <CheckCircleOutlineRoundedIcon sx={{ fontSize: 16 }} />
                : <SyncRoundedIcon sx={{ fontSize: 16 }} />}
            <Typography variant="caption" sx={{ fontSize: 11.5, lineHeight: 1.25, flexGrow: 1 }}>
              {startupRefresh.status === 'running'
                ? startupRefresh.label
                : startupRefresh.status === 'disabled'
                  ? 'Aktualizacja przy starcie wyłączona'
                : startupRefresh.completedAt
                  ? <RefreshIssuesTip issues={startupRefresh.issues} placement="right">{startupRefresh.status === 'partial' ? 'Odświeżono częściowo' : 'Dane aktualne'}</RefreshIssuesTip>
                  : 'Dane czekają na odświeżenie'}
            </Typography>
            {startupRefresh.status === 'running'
              ? <Typography variant="caption" fontWeight={600}>{startupRefresh.progress}%</Typography>
              : <Tooltip title="Odśwież wszystko"><span><IconButton size="small" color="primary" disabled={refreshDisabled} onClick={onRefresh} aria-label="Odśwież wszystkie dane" data-tour="refresh"><SyncRoundedIcon sx={{ fontSize: 17 }} /></IconButton></span></Tooltip>}
          </Stack>
          {startupRefresh.status === 'running' && <LinearProgress variant="determinate" value={startupRefresh.progress} sx={{ mt: 0.75, height: 4, borderRadius: 3 }} />}
          </Box>
          <Divider />
          <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 0.35 }}>
            <Avatar sx={{ width: 32, height: 32, fontSize: 11, bgcolor: mode === 'dark' ? '#6B5343' : '#F0C9A8', color: mode === 'dark' ? '#F7E6D5' : '#5A3B2A' }}>{activeProfileInitials}</Avatar>
            <Box sx={{ minWidth: 0, flexGrow: 1 }}><Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{activeProfile?.name ?? 'Profil użytkownika'}</Typography></Box>
            <IconButton size="small" aria-label="Menu profilu" data-tour="profile-menu" onClick={(event) => setProfileMenuAnchor(event.currentTarget)}><MoreHorizIcon fontSize="small" /></IconButton>
            {onToggleCollapsed && <Tooltip title="Zwiń pasek boczny"><IconButton size="small" ref={toggleRef} aria-label="Zwiń pasek boczny" aria-expanded data-sidebar-toggle data-tour="sidebar-toggle" onClick={toggleCollapsed}><KeyboardDoubleArrowLeftRoundedIcon fontSize="small" /></IconButton></Tooltip>}
          </Stack>
          {profileMenu}
        </Stack>
      </Box>
      )}
    </Box>
  );
}
