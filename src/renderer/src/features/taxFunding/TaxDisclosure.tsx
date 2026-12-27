import { useId, type ReactNode } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Box, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

/** Secondary material stays available without competing with the current task. */
export function TaxDisclosure({ title, description, count, defaultExpanded = false, children }: { title: string; description?: string; count?: number; defaultExpanded?: boolean; children: ReactNode }) {
  const id = useId();
  return <Accordion disableGutters defaultExpanded={defaultExpanded} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px !important', overflow: 'hidden', '&:before': { display: 'none' } }}>
    <AccordionSummary id={`${id}-heading`} aria-label={title} aria-controls={`${id}-content`} expandIcon={<ExpandMoreIcon fontSize="small" />} sx={{ minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 1.5, minWidth: 0 } }}>
      <Typography component="span" variant="body2" sx={{ fontWeight: 650, fontSize: 15 }}>{title}</Typography>
      {count !== undefined && <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 'auto', pl: 2, pr: 1, fontVariantNumeric: 'tabular-nums' }}>{count}</Typography>}
    </AccordionSummary>
    <AccordionDetails id={`${id}-content`} sx={{ px: 2.5, pb: 2.5, pt: 0 }}>
      {description && <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: '80ch' }}>{description}</Typography>}
      <Box sx={{ minWidth: 0 }}>{children}</Box>
    </AccordionDetails>
  </Accordion>;
}
