// Na dużym oknie ekran sięga dołu: ostatni blok zajmuje wolne miejsce zamiast zostawiać pustą stronę.
// Działa tylko przez nieprzerwany łańcuch kontenerów od powłoki, więc każdy poziom dodaje ten styl u siebie.
export const fillHeightSx = {
  display: { lg: 'flex' },
  flexDirection: { lg: 'column' },
  flexGrow: { lg: 1 },
  '& > :last-child': { flexGrow: { lg: 1 } }
} as const;
