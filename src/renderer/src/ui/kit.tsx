/**
 * Komponenty bazowe.
 * Nie zawierają logiki biznesowej — można je stopniowo podmieniać w istniejących ekranach
 * bez zmiany obliczeń i przepływów danych.
 */
import { memo, type ReactNode } from 'react';
import { alpha, Box, Button, ButtonBase, Card, CardContent, Chip, Divider, Drawer, IconButton, Stack, Typography, useTheme, type Theme } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

type Tone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info' | 'primary';

function toneColor(tone: Tone, palette: Theme['palette']): string {
  switch (tone) {
    case 'positive': return palette.success.main;
    case 'negative': return palette.error.main;
    case 'warning': return palette.warning.main;
    case 'info': return palette.info.main;
    case 'primary': return palette.primary.main;
    default: return palette.text.secondary;
  }
}

/** Karta sekcji: nagłówek (eyebrow + tytuł), opcjonalne akcje po prawej, treść. */
export const SectionCard = memo(function SectionCard({ eyebrow, title, subtitle, action, children, padding = 2.5 }: {
  eyebrow?: string;
  title?: ReactNode;
  /** Krótki opis pod tytułem (np. co pokazuje wykres). */
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  padding?: number;
}): JSX.Element {
  return (
    <Card variant="outlined" sx={{ height: '100%', minWidth: 0 }}>
      <CardContent sx={{ p: padding, '&:last-child': { pb: padding } }}>
        {(title || eyebrow || action) && (
          <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={2} mb={2} useFlexGap flexWrap="wrap">
            <Box sx={{ minWidth: 0, flex: '1 1 200px' }}>
              {title && <Typography variant="h6" component="h2" sx={{ fontSize: 16, lineHeight: 1.35 }}>{title}</Typography>}
              {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, fontSize: 13 }}>{subtitle}</Typography>}
            </Box>
            {action}
          </Stack>
        )}
        {children}
      </CardContent>
    </Card>
  );
});

/** Kafel KPI. Wariant `hero` to główna liczba ekranu (np. majątek netto) — jasne tło w kolorze tonu. */
export const KpiCard = memo(function KpiCard({ label, value, caption, tone = 'neutral', icon, iconAction, hero = false, footer }: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  /** Mała akcja (np. przycisk-ikona) pod ikoną kafla — bez rozpychania treści napisem. */
  iconAction?: ReactNode;
  hero?: boolean;
  footer?: ReactNode;
}): JSX.Element {
  const theme = useTheme();
  const accent = toneColor(tone, theme.palette);
  const heroColor = tone === 'neutral' ? theme.palette.primary.main : accent;
  const heroBg = alpha(heroColor, theme.palette.mode === 'dark' ? 0.16 : 0.1);
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        minWidth: 0,
        ...(hero ? { bgcolor: heroBg, borderColor: alpha(heroColor, 0.3) } : {})
      }}
    >
      <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2.25 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
          <Typography variant="caption" sx={{ fontWeight: 600, color: hero ? heroColor : 'text.secondary' }}>{label}</Typography>
          {(icon || iconAction) && (
            // Akcja wisi pod ikoną (absolutnie), więc wartość kafla zostaje na tej samej wysokości co w sąsiednich kaflach.
            <Box sx={{ position: 'relative', flexShrink: 0, width: 32, height: 32 }}>
              {icon && <Box aria-hidden sx={{ width: 32, height: 32, borderRadius: '9px', display: 'grid', placeItems: 'center', bgcolor: alpha(hero ? heroColor : theme.palette.primary.main, hero ? 0.16 : 0.1), color: hero ? heroColor : 'primary.main', '& svg': { fontSize: 18 } }}>{icon}</Box>}
              {iconAction && <Box sx={{ position: icon ? 'absolute' : 'static', top: 38, right: 0 }}>{iconAction}</Box>}
            </Box>
          )}
        </Stack>
        <Typography sx={{ mt: 1, fontWeight: 700, fontSize: hero ? { xs: 28, md: 32 } : { xs: 22, md: 'clamp(17px, 1.55vw, 24px)' }, lineHeight: 1.15, letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums', overflowWrap: 'normal', wordBreak: 'keep-all' }}>{value}</Typography>
        {caption && (
          <Typography variant="caption" component="div" sx={{ mt: 0.75, fontWeight: hero ? 600 : 400, color: hero ? heroColor : tone === 'neutral' ? 'text.secondary' : accent }}>{caption}</Typography>
        )}
        {footer && <Box sx={{ mt: 1.5 }}>{footer}</Box>}
      </CardContent>
    </Card>
  );
});

/** Etykieta statusu w kształcie pigułki (np. „Bez kategorii”, „Zapada 22.11”). */
export function StatusPill({ label, tone = 'neutral' }: { label: ReactNode; tone?: Tone }): JSX.Element {
  const theme = useTheme();
  const color = toneColor(tone, theme.palette);
  return (
    <Chip
      size="small"
      label={label}
      sx={{ height: 24, fontSize: 12, fontWeight: 650, bgcolor: alpha(color, theme.palette.mode === 'dark' ? 0.22 : 0.12), color: tone === 'neutral' ? 'text.primary' : color, border: 0 }}
    />
  );
}

/** Pasek z informacją i akcją, która rozwiązuje problem (zamiast samego komunikatu). */
export function ActionAlert({ tone = 'warning', title, description, actionLabel, onAction }: {
  tone?: Tone;
  title: ReactNode;
  description?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}): JSX.Element {
  // Neutralny wiersz (bez kolorowego tła): kolor niesie tylko znacznik po lewej, żeby lista uwag nie dominowała ekranu.
  const theme = useTheme();
  const color = toneColor(tone, theme.palette);
  const mark = tone === 'negative' ? '!' : tone === 'warning' ? '!' : tone === 'positive' ? '✓' : 'i';
  return (
    <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', px: 1.75, py: 1.25, borderRadius: '12px', border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Box aria-hidden sx={{ width: 26, height: 26, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700, color, bgcolor: alpha(color, theme.palette.mode === 'dark' ? 0.18 : 0.12) }}>{mark}</Box>
      <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.4 }}>{title}</Typography>
        {description ? <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.4 }}>{description}</Typography> : null}
      </Box>
      {actionLabel && onAction && <Button size="small" variant="outlined" onClick={onAction} sx={{ flex: 'none' }}>{actionLabel}</Button>}
    </Box>
  );
}

/** Filtr w kształcie pigułki — aktywny ma tło akcentu i przycisk usuwania. */
export function FilterChip({ label, active = false, onClick, onDelete }: { label: string; active?: boolean; onClick?: () => void; onDelete?: () => void }): JSX.Element {
  return (
    <Chip
      label={active ? label : `+ ${label}`}
      onClick={onClick}
      onDelete={active ? onDelete : undefined}
      variant={active ? 'filled' : 'outlined'}
      color={active ? 'primary' : 'default'}
      sx={{ height: 32, fontSize: 12.5, ...(active ? {} : { bgcolor: 'background.paper' }) }}
    />
  );
}

/** Pozioma belka postępu z opisem (budżet, alokacja vs cel). */
export function ProgressRow({ label, value, max, valueLabel, tone = 'primary' }: { label: ReactNode; value: number; max: number; valueLabel?: ReactNode; tone?: Tone }): JSX.Element {
  const theme = useTheme();
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" gap={1}>
        <Typography variant="body2">{label}</Typography>
        {valueLabel && <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{valueLabel}</Typography>}
      </Stack>
      <Box sx={{ mt: 0.75, height: 8, borderRadius: 4, bgcolor: alpha(theme.palette.text.primary, 0.07) }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <Box sx={{ width: `${pct}%`, height: 8, borderRadius: 4, bgcolor: toneColor(tone, theme.palette) }} />
      </Box>
    </Box>
  );
}

/** Pasek ekranu: tytuł z krótkim kontekstem po lewej, główne akcje po prawej. */
/** Nagłówek zakładki. Podpis obok tytułu (context) pokazujemy tylko tam, gdzie niesie informację (Dashboard) — showContext. */
export function PageToolbar({ title, context, actions, showContext = false }: { title: ReactNode; context?: ReactNode; actions?: ReactNode; showContext?: boolean }): JSX.Element {
  return (
    <Stack data-tour="page-toolbar" direction="row" alignItems="center" justifyContent="space-between" gap={1.5} useFlexGap flexWrap="wrap">
      <Stack direction="row" alignItems="baseline" gap={1.25} useFlexGap flexWrap="wrap" sx={{ minWidth: 0 }}>
        <Typography component="h2" sx={{ fontSize: 22, fontWeight: 650, letterSpacing: '-0.01em', lineHeight: 1.25 }}>{title}</Typography>
        {showContext && context && <Typography variant="body2" color="text.secondary">{context}</Typography>}
      </Stack>
      {actions && <Stack direction="row" gap={1} useFlexGap flexWrap="wrap">{actions}</Stack>}
    </Stack>
  );
}

/** Kafel wyboru (konto, rachunek): nazwa i opis; wybrany ma tło i obramowanie akcentu. */
export function SelectTile({ label, detail, badge, selected, onClick }: { label: ReactNode; detail?: ReactNode; /** Mała plakietka pod opisem (np. „3 bez kategorii”). */ badge?: ReactNode; selected: boolean; onClick: () => void }): JSX.Element {
  const theme = useTheme();
  const accent = theme.palette.primary.main;
  return (
    <ButtonBase
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      sx={{
        minHeight: 68, minWidth: { xs: '100%', sm: 200 }, maxWidth: 320, px: 2, py: 1.25, gap: 0.25, borderRadius: '12px', border: 1, textAlign: 'left',
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center',
        borderColor: selected ? accent : 'divider',
        bgcolor: selected ? alpha(accent, theme.palette.mode === 'dark' ? 0.16 : 0.1) : 'background.paper',
        color: selected ? (theme.palette.mode === 'dark' ? accent : theme.palette.primary.dark) : 'text.primary',
        transition: 'border-color 160ms ease, background-color 160ms ease',
        '&:hover': { borderColor: selected ? accent : 'text.secondary' },
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: accent, outlineOffset: 2 }
      }}
    >
      <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{label}</Typography>
      {detail && <Typography component="span" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}>{detail}</Typography>}
      {badge && <Typography component="span" sx={{ mt: 0.25, fontSize: 11.5, fontWeight: 650, color: 'warning.main' }}>{badge}</Typography>}
    </ButtonBase>
  );
}

/** Pasek kroków procesu (np. import): wykonane i bieżący w kolorze akcentu. */
export function StepBar({ steps, current }: { steps: string[]; current: number }): JSX.Element {
  const theme = useTheme();
  return (
    <Box component="ol" aria-label="Kroki" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`, gap: 0.75 }}>
      {steps.map((step, index) => (
        <Box component="li" key={step} aria-current={index === current ? 'step' : undefined} sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, fontSize: 12, fontWeight: 600, color: index <= current ? 'text.primary' : 'text.secondary' }}>
          <Box aria-hidden sx={{ height: 4, borderRadius: 2, bgcolor: index <= current ? 'primary.main' : alpha(theme.palette.text.primary, 0.08) }} />
          {index + 1}. {step}
        </Box>
      ))}
    </Box>
  );
}

/** Panel boczny z prawej (formularze i procesy wyjęte z ekranu): nagłówek, treść, opcjonalna stopka. */
export function SidePanel({ open, onClose, eyebrow, title, width = 560, children, footer }: {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: ReactNode;
  width?: number;
  children: ReactNode;
  footer?: ReactNode;
}): JSX.Element {
  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: `min(${width}px, 100vw)`, display: 'flex', flexDirection: 'column' } }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1} sx={{ px: 2.5, py: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h2" sx={{ fontSize: 16, lineHeight: 1.35 }}>{title}</Typography>
        </Box>
        <IconButton aria-label="Zamknij panel" onClick={onClose}><CloseRoundedIcon /></IconButton>
      </Stack>
      <Divider />
      <Box sx={{ flex: 1, overflowY: 'auto', px: 2.5, py: 2 }}>{children}</Box>
      {footer && <><Divider /><Box sx={{ px: 2.5, py: 1.75 }}>{footer}</Box></>}
    </Drawer>
  );
}

/** Zakładki sekcji ekranu w kształcie pigułek: wybrana wypełniona akcentem. */
export function SectionTabs<T extends string>({ value, onChange, options, label, compact = false }: { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode }[]; label: string; /** Węższe zakładki w oknie do 1450 px, gdy obok stoi tytuł i przyciski. */ compact?: boolean }): JSX.Element {
  const theme = useTheme();
  return (
    <Box role="tablist" aria-label={label} sx={{ display: 'inline-flex', flexWrap: 'wrap', gap: 0.5, p: 0.5, borderRadius: '11px', bgcolor: theme.palette.mode === 'dark' ? alpha(theme.palette.text.primary, 0.06) : alpha(theme.palette.text.primary, 0.04), alignSelf: 'flex-start', maxWidth: '100%' }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <ButtonBase
            key={option.value}
            role="tab"
            aria-selected={selected}
            data-tour={`section-${option.value}`}
            onClick={() => onChange(option.value)}
            sx={{
              minHeight: 38, px: 1.75, borderRadius: '8px', fontSize: 13.5, fontWeight: selected ? 650 : 500, ...(compact ? { '@media (max-width: 1450px)': { px: 1, fontSize: 13 } } : {}),
              bgcolor: selected ? 'primary.main' : 'transparent', color: selected ? 'primary.contrastText' : 'text.secondary',
              transition: 'background-color 160ms ease, color 160ms ease',
              '&:hover': { bgcolor: selected ? 'primary.dark' : alpha(theme.palette.text.primary, 0.06) },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: theme.palette.primary.main, outlineOffset: 2 }
            }}
          >
            {option.label}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** Mały wykres liniowy trendu (np. majątek netto w kaflu KPI). Bez osi — tylko kształt zmian. */
export function Sparkline({ values, color, label, height = 36 }: { values: number[]; color?: string; label: string; height?: number }): JSX.Element | null {
  const theme = useTheme();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${(1 - (value - min) / span) * 90 + 5}`).join(' ');
  return (
    <Box component="svg" role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" sx={{ display: 'block', width: '100%', height }}>
      <polyline points={points} fill="none" stroke={color ?? theme.palette.primary.main} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </Box>
  );
}

/** Pionowe menu sekcji (np. Ustawienia): nazwa i krótki opis; wybrana pozycja w kolorze akcentu. */
export function SectionNav<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode; description?: ReactNode }[]; label: string }): JSX.Element {
  const theme = useTheme();
  return (
    <Box role="tablist" aria-orientation="vertical" aria-label={label} sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, p: 1, borderRadius: '12px', border: 1, borderColor: 'divider', bgcolor: 'background.paper', position: { md: 'sticky' }, top: { md: 88 } }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <ButtonBase
            key={option.value}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            sx={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', px: 1.5, py: 1.1, borderRadius: '9px',
              bgcolor: selected ? alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.16 : 0.1) : 'transparent',
              color: selected ? (theme.palette.mode === 'dark' ? 'primary.main' : 'primary.dark') : 'text.primary',
              '&:hover': { bgcolor: selected ? alpha(theme.palette.primary.main, 0.14) : alpha(theme.palette.text.primary, 0.05) },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: theme.palette.primary.main, outlineOffset: 2 }
            }}
          >
            <Typography component="span" sx={{ fontSize: 14, fontWeight: 650 }}>{option.label}</Typography>
            {option.description && <Typography component="span" sx={{ fontSize: 12, color: selected ? 'inherit' : 'text.secondary', opacity: selected ? 0.85 : 1 }}>{option.description}</Typography>}
          </ButtonBase>
        );
      })}
    </Box>
  );
}
