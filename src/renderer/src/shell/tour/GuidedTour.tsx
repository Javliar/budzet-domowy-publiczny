import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Modal from '@mui/material/Modal';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { placeCard, type Size } from './tourLayout';
import { firstStepOf, TOUR_CHAPTERS, TOUR_STEPS, type TourPlace } from './tourSteps';
import { useTourTargets } from './useTourTargets';

type GuidedTourProps = {
  open: boolean;
  onClose: () => void;
  /** Przejście na ekran, o którym mówi krok. Samouczek niczego nie klika ani nie zapisuje. */
  onGoTo: (place: TourPlace) => void;
  /** Wąskie okno: menu jest schowane pod przyciskiem ☰. */
  narrow: boolean;
};

const CARD_WIDTH = 420;

function useViewport(): Size {
  const read = (): Size => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = (): void => setSize(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

/** Samouczek „co gdzie jest”: przechodzi po ekranach i podświetla prawdziwe przyciski. */
export function GuidedTour({ open, onClose, onGoTo, narrow }: GuidedTourProps): JSX.Element | null {
  // null = spis treści
  const [index, setIndex] = useState<number | null>(null);
  const [cardSize, setCardSize] = useState<Size>({ width: CARD_WIDTH, height: 280 });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const viewport = useViewport();
  const step = open && index !== null ? TOUR_STEPS[index] ?? null : null;
  const highlights = useTourTargets(step);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const { offsetWidth: width, offsetHeight: height } = card;
    setCardSize((current) => (current.width === width && current.height === height ? current : { width, height }));
  }, [open, index, viewport, narrow]);

  if (!open) return null;

  const goToStep = (next: number): void => {
    const place = TOUR_STEPS[next]?.place;
    if (place) onGoTo(place);
    setIndex(next);
  };
  const close = (): void => { setIndex(null); onClose(); };
  const isLast = index === TOUR_STEPS.length - 1;
  const forward = (): void => { if (index === null) return; if (isLast) close(); else goToStep(index + 1); };
  const back = (): void => { if (index === null) return; if (index === 0) setIndex(null); else goToStep(index - 1); };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (index === null) return;
    // Strzałka w prawo nie kończy samouczka: przytrzymany klawisz nie zamknie go przypadkiem.
    if (event.key === 'ArrowRight' && !isLast) { event.preventDefault(); forward(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
  };

  const place = placeCard(highlights, cardSize, viewport);
  const chapter = step ? TOUR_CHAPTERS.find((item) => item.id === step.chapter) : undefined;

  return (
    <Modal open hideBackdrop disableScrollLock onClose={(_event, reason) => { if (reason === 'escapeKeyDown') close(); }} aria-labelledby="tour-title" aria-describedby="tour-text">
      <Box onKeyDown={onKeyDown} data-guided-tour={step?.id ?? 'contents'} sx={{ outline: 'none' }} tabIndex={-1}>
        <Box component="svg" aria-hidden sx={{ position: 'fixed', inset: 0, width: '100%', height: '100%' }}>
          <defs>
            <mask id="tour-cutouts">
              <rect width="100%" height="100%" fill="white" />
              {highlights.map((h, i) => <rect key={i} x={h.left} y={h.top} width={h.width} height={h.height} rx={12} fill="black" />)}
            </mask>
          </defs>
          <rect width="100%" height="100%" fill="rgba(8, 14, 11, 0.55)" mask="url(#tour-cutouts)" />
          {highlights.map((h, i) => <Box component="rect" key={i} data-tour-highlight x={h.left} y={h.top} width={h.width} height={h.height} rx={12} fill="none" strokeWidth={2.5} sx={{ stroke: (t) => t.palette.primary.main }} />)}
        </Box>
        <Paper
          ref={cardRef}
          elevation={12}
          sx={{ position: 'fixed', left: place.left, top: place.top, width: `min(${CARD_WIDTH}px, calc(100vw - 32px))`, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', borderRadius: '16px', border: 1, borderColor: 'divider', p: 2.5 }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} sx={{ mb: 0.75 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              {step && index !== null ? `${chapter?.title} · ${index + 1} z ${TOUR_STEPS.length}` : 'Samouczek'}
            </Typography>
            <IconButton size="small" aria-label="Zamknij samouczek" onClick={close} sx={{ mr: -0.75, mt: -0.75 }}><CloseRoundedIcon fontSize="small" /></IconButton>
          </Stack>
          {step && index !== null ? <>
            <LinearProgress variant="determinate" value={((index + 1) / TOUR_STEPS.length) * 100} aria-hidden sx={{ height: 4, borderRadius: 2, mb: 1.75 }} />
            <Box aria-live="polite">
              <Typography id="tour-title" component="h2" sx={{ fontSize: 18, fontWeight: 650, lineHeight: 1.3, mb: 0.75 }}>{step.title}</Typography>
              <Box id="tour-text">
                <Typography variant="body2">{step.text}</Typography>
                {step.bullets && <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.25, '& li': { mb: 0.5 } }}>{step.bullets.map((bullet) => <Typography component="li" variant="body2" color="text.secondary" key={bullet}>{bullet}</Typography>)}</Box>}
                {narrow && step.narrowHint && <Typography variant="body2" sx={{ mt: 1, fontWeight: 600 }}>{step.narrowHint}</Typography>}
              </Box>
            </Box>
            <Stack direction="row" alignItems="center" gap={1} sx={{ mt: 2 }}>
              <Button size="small" color="inherit" onClick={() => setIndex(null)} sx={{ color: 'text.secondary', ml: -0.75 }}>Spis treści</Button>
              <Box sx={{ flexGrow: 1 }} />
              <Button variant="outlined" onClick={back}>Wstecz</Button>
              <Button variant="contained" autoFocus onClick={forward}>{isLast ? 'Zakończ' : 'Dalej'}</Button>
            </Stack>
          </> : <>
            <Typography id="tour-title" component="h2" sx={{ fontSize: 20, fontWeight: 650, lineHeight: 1.3 }}>Zobacz, co gdzie jest</Typography>
            <Typography id="tour-text" variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>Samouczek przechodzi po ekranach i podświetla przyciski. Niczego nie zmienia w Twoich danych. Zacznij od początku albo wybierz rozdział.</Typography>
            <Stack component="ol" gap={0.75} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {TOUR_CHAPTERS.map((item, position) => (
                <Box component="li" key={item.id}>
                  <ButtonBase onClick={() => goToStep(firstStepOf(item.id))} sx={{ width: '100%', textAlign: 'left', justifyContent: 'flex-start', gap: 1.5, px: 1.5, py: 1, borderRadius: '10px', border: 1, borderColor: 'divider', '&:hover': { borderColor: 'primary.main' }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
                    <Typography component="span" color="primary" fontWeight={700}>{position + 1}</Typography>
                    <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography component="span" variant="body2" fontWeight={650} sx={{ display: 'block' }}>{item.title}</Typography>
                      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block' }}>{item.description}</Typography>
                    </Box>
                    <ChevronRightRoundedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                  </ButtonBase>
                </Box>
              ))}
            </Stack>
            <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ mt: 2 }}>
              <Button color="inherit" onClick={close} sx={{ color: 'text.secondary' }}>Zamknij</Button>
              <Button variant="contained" autoFocus onClick={() => goToStep(0)}>Zacznij od początku</Button>
            </Stack>
          </>}
        </Paper>
      </Box>
    </Modal>
  );
}
