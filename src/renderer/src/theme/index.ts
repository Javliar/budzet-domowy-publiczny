import { createTheme, type Theme } from '@mui/material/styles';

/*
 * Paleta aplikacji (nazwy tokenów --os-* w komentarzach).
 * Bez zmian zostają kolory zysku i straty (`semantic.positive/negative` + tła) oraz kolory serii wykresów
 * (`ui/chartColors.ts`) — pilnują ich testy. `chart` to siatka, oś i podpowiedź.
 */
export const sand = {
  light: {
    background: {
      app: '#FFFFFF', // --os-bg
      sidebar: '#EDF0F3', // --os-sidebar
      surface: '#FFFFFF', // --os-surface
      surfaceMuted: '#F5F7F9', // --os-soft
      surfaceElevated: '#FFFFFF' // --os-surface
    },
    border: { default: '#E1E5E9', subtle: '#E8EDF1', strong: '#C5CDD5' }, // --os-line, --os-strong, --os-line-strong
    text: { primary: '#17221D', secondary: '#5B6862', muted: '#66736C', disabled: '#A0ABA5', inverse: '#FFFFFF' }, // --os-ink, --os-muted, --os-faint, —, --os-on-primary
    brand: { primary: '#1D7656', hover: '#165E45', active: '#165E45', soft: '#F5F7F9', subtle: '#E5F4ED' }, // --os-primary, --os-primary-hover, --os-soft, --os-primary-soft
    semantic: {
      positive: '#078A5B',
      positiveSoft: '#E4F3EA',
      negative: '#D33F3F',
      negativeSoft: '#F8E5E2',
      warning: '#946508', // --os-gold
      warningSoft: '#FFF2D2', // --os-gold-soft
      info: '#2F6690', // --os-blue
      infoSoft: '#E6F0F8' // --os-blue-soft
    },
    // Siatka --os-strong, oś --os-line-strong, podpowiedź odwrócona (--os-ink na białym tekście).
    chart: { grid: '#E8EDF1', axis: '#C5CDD5', tooltipBackground: '#17221D', tooltipText: '#FFFFFF', selection: '#23825F' }
  },
  dark: {
    background: {
      app: '#1C1C1B', // --os-bg
      sidebar: '#141414', // --os-sidebar
      surface: '#212120', // --os-surface
      surfaceMuted: '#292927', // --os-soft
      surfaceElevated: '#323230' // --os-strong
    },
    border: { default: '#383835', subtle: '#2E2E2C', strong: '#575750' }, // --os-line, (między soft a line), --os-line-strong
    text: { primary: '#EFEEE9', secondary: '#B0AFA7', muted: '#AAA9A2', disabled: '#6E6D68', inverse: '#0E1B15' }, // --os-ink, --os-muted, --os-faint, —, --os-on-primary
    brand: { primary: '#5FC39A', hover: '#7FD2AE', active: '#4BAF87', soft: '#292927', subtle: '#1F3229' }, // --os-primary, --os-primary-hover, —, --os-soft, --os-primary-soft
    semantic: {
      positive: '#66B889',
      positiveSoft: '#203D2C',
      negative: '#E2776F',
      negativeSoft: '#482724',
      warning: '#E0BA70', // --os-gold
      warningSoft: '#3C321F', // --os-gold-soft
      info: '#A0C7E3', // --os-blue
      infoSoft: '#253440' // --os-blue-soft
    },
    // Siatka między --os-soft a --os-line, oś --os-line-strong, podpowiedź odwrócona (jasna --os-ink, tekst --os-bg).
    chart: { grid: '#2E2E2C', axis: '#575750', tooltipBackground: '#EFEEE9', tooltipText: '#1C1C1B', selection: '#23825F' }
  }
} as const;

/** Miękki cień kart, promień 12 px, mocniejsze nagłówki. */
export const surfaceShadow = {
  light: '0 3px 12px rgba(29, 52, 41, 0.055)',
  dark: '0 12px 34px rgba(0, 0, 0, 0.25)'
} as const;

// Pasek przewijania (uchwyt i tor) w kolorach motywu. Ustawiony na <html>, dziedziczy się na każde przewijane miejsce;
// bez tego system rysuje jasny pasek także w ciemnym motywie.
const scrollbarColor = (mode: 'light' | 'dark'): string => `${sand[mode].text.muted} transparent`;

const shared = {
  shape: { borderRadius: 9 },
  typography: {
    fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
    h4: { fontWeight: 650, letterSpacing: '-0.01em', fontSize: 28, lineHeight: 1.2 },
    h5: { fontWeight: 650, letterSpacing: '-0.01em', fontSize: 22, lineHeight: 1.25 },
    h6: { fontWeight: 650, letterSpacing: 0 },
    subtitle1: { fontWeight: 600, letterSpacing: 0 },
    subtitle2: { fontWeight: 500, letterSpacing: 0 },
    overline: { fontSize: 11.5, fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1.5, textTransform: 'uppercase' as const },
    button: { fontWeight: 650, letterSpacing: 0, textTransform: 'none' as const }
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          textRendering: 'optimizeLegibility',
          fontVariantNumeric: 'tabular-nums',
          '& strong, & b': { fontWeight: 600 }
        },
        '*': {
          scrollbarWidth: 'thin'
        },
        'button:focus-visible, [role="button"]:focus-visible, a:focus-visible': { outline: '2px solid currentColor', outlineOffset: 3 },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': { animationDuration: '0.01ms !important', animationIterationCount: '1 !important', transitionDuration: '0.01ms !important', scrollBehavior: 'auto !important' }
        }
      }
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          backgroundImage: 'none',
          overflow: 'hidden'
        }
      }
    },
    MuiCardHeader: {
      styleOverrides: {
        root: {
          padding: '20px 20px 8px',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12
        },
        content: { minWidth: 0, flex: '1 1 220px' },
        title: { fontSize: 16, lineHeight: 1.4, fontWeight: 650 },
        subheader: { marginTop: 4, fontSize: 13, lineHeight: 1.5 },
        action: {
          alignSelf: 'center',
          marginTop: 0,
          marginRight: 0,
          marginLeft: 'auto',
          maxWidth: '100%'
        }
      }
    },
    MuiCardContent: {
      styleOverrides: {
        root: {
          padding: '16px 20px 20px',
          '&:last-child': { paddingBottom: 20 }
        }
      }
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 9, minHeight: 40, paddingInline: 16, fontWeight: 650, lineHeight: 1.5, transition: 'background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1)' },
        sizeSmall: { minHeight: 34, paddingInline: 12 },
        contained: { boxShadow: 'none' },
        outlined: { borderWidth: 1 }
      }
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 999, fontWeight: 650 }
      }
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' }
      }
    },
    MuiTable: {
      styleOverrides: {
        root: {
          tableLayout: 'fixed',
          minWidth: 1040,
          borderCollapse: 'separate',
          borderSpacing: 0,
          '& th': {
            minWidth: 112,
            maxWidth: 560,
            overflow: 'hidden',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere'
          },
          // Długie wartości zawijamy w komórce (zamiast ucinać wielokropkiem), a bardzo długie słowa (np. numery
          // referencyjne) łamiemy, żeby nie rozpychały tabeli.
          '& td': {
            minWidth: 112,
            overflow: 'hidden',
            whiteSpace: 'normal',
            overflowWrap: 'break-word'
          },
          '& .MuiTextField-root': { minWidth: 0 }
        }
      }
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottomWidth: 1, padding: '12px 12px', fontSize: 13, lineHeight: 1.5 },
        head: {
          position: 'sticky',
          top: 0,
          zIndex: 2,
          fontSize: 12,
          fontWeight: 500,
          textTransform: 'none' as const,
          verticalAlign: 'top'
        }
      }
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 160ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&:last-child td': { borderBottom: 0 }
        }
      }
    },
    MuiTextField: {
      defaultProps: {
        variant: 'outlined' as const,
        size: 'small' as const,
        InputLabelProps: { shrink: true }
      }
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 9 },
        input: { paddingTop: 9, paddingBottom: 9 }
      }
    },
    MuiInputLabel: {
      styleOverrides: { root: { fontSize: 13 } }
    },
    MuiMenuItem: {
      styleOverrides: { root: { minHeight: 36, fontSize: 14, whiteSpace: 'normal', overflowWrap: 'break-word' } }
    },
    // Wybrana wartość listy (np. długa nazwa kategorii) zawija się w polu zamiast znikać za wielokropkiem.
    // break-word, nie anywhere: „anywhere” zmniejsza minimalną szerokość pola i w wąskiej komórce łamie tekst po literze.
    MuiSelect: {
      styleOverrides: { select: { whiteSpace: 'normal', overflowWrap: 'break-word', textOverflow: 'clip', height: 'auto', lineHeight: 1.35 } }
    },
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 40 },
        flexContainer: { gap: 4 },
        indicator: { display: 'none' }
      }
    },
    MuiTab: {
      styleOverrides: {
        root: ({ theme }: { theme: Theme }) => ({
          minHeight: 40,
          minWidth: 0,
          borderRadius: 8,
          fontWeight: 500,
          paddingInline: 16,
          textTransform: 'none' as const,
          transition: 'background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)',
          '&:hover': { backgroundColor: theme.palette.action.hover },
          '&.Mui-selected': { backgroundColor: theme.palette.primary.main, color: theme.palette.primary.contrastText }
        })
      }
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { borderRadius: 6, fontSize: 12 } }
    },
    // Bez nadpisywania maxWidth: rozmiary xs/sm/md z propsów dialogu muszą działać (inaczej fullWidth rozciąga okno na cały ekran).
    MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
    MuiDialogTitle: { styleOverrides: { root: { padding: '20px 20px 12px', fontSize: 20, fontWeight: 500, lineHeight: 1.4 } } },
    MuiDialogContent: { styleOverrides: { root: { padding: '12px 20px 20px' } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '12px 20px 20px', gap: 8, flexWrap: 'wrap', '& > :not(style) ~ :not(style)': { marginLeft: 0 } } } },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 8, '& .MuiSvgIcon-root': { fontSize: 18 } } } },
    MuiAccordion: { defaultProps: { disableGutters: true }, styleOverrides: { root: { backgroundImage: 'none', boxShadow: 'none' } } }
  }
} as const;

export const lightTheme: Theme = createTheme({
  ...shared,
  palette: {
    mode: 'light',
    primary: { main: sand.light.brand.primary, dark: sand.light.brand.active, light: sand.light.brand.hover, contrastText: sand.light.text.inverse },
    secondary: { main: '#65717C' },
    background: { default: sand.light.background.app, paper: sand.light.background.surface },
    divider: sand.light.border.default,
    text: { primary: sand.light.text.primary, secondary: sand.light.text.secondary, disabled: sand.light.text.disabled },
    success: { main: sand.light.semantic.positive },
    warning: { main: sand.light.semantic.warning },
    error: { main: sand.light.semantic.negative },
    info: { main: sand.light.semantic.info }
  },
  components: {
    ...shared.components,
    MuiCssBaseline: {
      styleOverrides: {
        ...shared.components.MuiCssBaseline.styleOverrides,
        html: { scrollbarColor: scrollbarColor('light') },
        body: {
          ...shared.components.MuiCssBaseline.styleOverrides.body,
          backgroundColor: sand.light.background.app
        }
      }
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderColor: sand.light.border.default,
          backgroundColor: sand.light.background.surface,
          borderRadius: 12,
          boxShadow: surfaceShadow.light
        }
      }
    },
    MuiTableCell: {
      styleOverrides: {
        ...shared.components.MuiTableCell.styleOverrides,
        head: {
          ...shared.components.MuiTableCell.styleOverrides.head,
          color: sand.light.text.secondary,
          backgroundColor: sand.light.background.surfaceMuted,
          borderBottomColor: sand.light.border.strong
        },
        root: {
          ...shared.components.MuiTableCell.styleOverrides.root,
          borderBottomColor: sand.light.border.subtle
        }
      }
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          ...shared.components.MuiTableRow.styleOverrides.root,
          '&:hover': { backgroundColor: sand.light.brand.soft }
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        ...shared.components.MuiButton.styleOverrides,
        outlined: {
          ...shared.components.MuiButton.styleOverrides.outlined,
          borderColor: sand.light.border.strong
        }
      }
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundColor: sand.light.background.sidebar,
          borderRightColor: sand.light.border.default
        }
      }
    }
  }
});

export const darkTheme: Theme = createTheme({
  ...shared,
  palette: {
    mode: 'dark',
    primary: { main: sand.dark.brand.primary, dark: sand.dark.brand.active, light: sand.dark.brand.hover, contrastText: sand.dark.text.inverse },
    secondary: { main: '#B7B7B0' },
    background: { default: sand.dark.background.app, paper: sand.dark.background.surface },
    divider: sand.dark.border.default,
    text: { primary: sand.dark.text.primary, secondary: sand.dark.text.secondary, disabled: sand.dark.text.disabled },
    success: { main: sand.dark.semantic.positive },
    warning: { main: sand.dark.semantic.warning },
    error: { main: sand.dark.semantic.negative },
    info: { main: sand.dark.semantic.info }
  },
  components: {
    ...shared.components,
    MuiCssBaseline: {
      styleOverrides: {
        ...shared.components.MuiCssBaseline.styleOverrides,
        html: { scrollbarColor: scrollbarColor('dark') },
        body: {
          ...shared.components.MuiCssBaseline.styleOverrides.body,
          backgroundColor: sand.dark.background.app,
          backgroundImage: 'none'
        }
      }
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderColor: sand.dark.border.default,
          backgroundColor: sand.dark.background.surface,
          borderRadius: 12,
          boxShadow: surfaceShadow.dark
        }
      }
    },
    MuiTableCell: {
      styleOverrides: {
        ...shared.components.MuiTableCell.styleOverrides,
        head: {
          ...shared.components.MuiTableCell.styleOverrides.head,
          color: sand.dark.text.secondary,
          backgroundColor: sand.dark.background.surfaceMuted,
          borderBottomColor: sand.dark.border.strong
        },
        root: {
          ...shared.components.MuiTableCell.styleOverrides.root,
          borderBottomColor: sand.dark.border.subtle
        }
      }
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          ...shared.components.MuiTableRow.styleOverrides.root,
          '&:hover': { backgroundColor: sand.dark.brand.soft }
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        ...shared.components.MuiButton.styleOverrides,
        outlined: {
          ...shared.components.MuiButton.styleOverrides.outlined,
          borderColor: sand.dark.border.strong
        }
      }
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundColor: sand.dark.background.sidebar,
          borderRightColor: sand.dark.border.subtle
        }
      }
    }
  }
});
