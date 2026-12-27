import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import InputBase from '@mui/material/InputBase';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { filterCommands, type PaletteCommand } from './commandSearch';

export type PaletteAction = PaletteCommand & { icon?: ReactNode; run: () => void };

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  commands: readonly PaletteAction[];
};

/** Wyszukiwarka globalna (Ctrl+K): szybkie przejście do zakładki, sekcji ustawień lub akcji. */
export function CommandPalette({ open, onClose, commands }: CommandPaletteProps): JSX.Element {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => { if (open) { setQuery(''); setActive(0); } }, [open]);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const runCommand = (command: PaletteAction | undefined): void => {
    if (!command) return;
    onClose();
    command.run();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      PaperProps={{ sx: { alignSelf: 'flex-start', mt: { xs: 8, md: 12 }, overflow: 'hidden' } }}
      aria-label="Wyszukiwarka"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
        <SearchRoundedIcon sx={{ color: 'text.secondary' }} />
        <InputBase
          autoFocus
          fullWidth
          placeholder="Przejdź do… (np. konta, podatki, backup)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          inputProps={{
            'aria-label': 'Szukaj zakładki lub akcji',
            role: 'combobox',
            'aria-expanded': true,
            'aria-controls': 'command-palette-results',
            'aria-activedescendant': results[active] ? `command-${results[active]!.id}` : undefined
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive((value) => Math.min(value + 1, results.length - 1)); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((value) => Math.max(value - 1, 0)); }
            else if (event.key === 'Enter') { event.preventDefault(); runCommand(results[active]); }
          }}
          sx={{ fontSize: 15 }}
        />
        <Typography variant="caption" color="text.secondary" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, px: 0.75, whiteSpace: 'nowrap' }}>Esc</Typography>
      </Box>
      <List id="command-palette-results" ref={listRef} role="listbox" dense sx={{ maxHeight: 380, overflowY: 'auto', py: 0.75 }}>
        {results.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 2 }}>Nic nie pasuje do „{query.trim()}”.</Typography>
        )}
        {results.map((command, index) => (
          <ListItemButton
            key={command.id}
            id={`command-${command.id}`}
            data-index={index}
            role="option"
            aria-selected={index === active}
            selected={index === active}
            onMouseMove={() => { if (index !== active) setActive(index); }}
            onClick={() => runCommand(command)}
            sx={{ mx: 0.75, borderRadius: '9px', minHeight: 40 }}
          >
            {command.icon && <ListItemIcon sx={{ minWidth: 32, color: 'text.secondary', '& svg': { fontSize: 18 } }}>{command.icon}</ListItemIcon>}
            <ListItemText primary={command.label} primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }} />
            <Typography variant="caption" color="text.secondary">{command.group}</Typography>
          </ListItemButton>
        ))}
      </List>
    </Dialog>
  );
}
