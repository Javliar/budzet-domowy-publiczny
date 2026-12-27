// Lista: czego nie odświeżono, dlaczego i co zrobić. Ta sama w dymku paska bocznego, na Przeglądzie i w alertach.
import type { ReactNode } from 'react';
import { Box, ButtonBase, Stack, Tooltip, Typography } from '@mui/material';
import { REFRESH_AREA_LABEL, groupRefreshIssues, subjectList, type RefreshIssue } from '@shared/refresh/refreshIssues';

const MAX_GROUPS = 5;

export function RefreshIssueList({ issues }: { issues: readonly RefreshIssue[] }): JSX.Element {
  const groups = groupRefreshIssues(issues), hidden = groups.length - MAX_GROUPS;
  return <Stack component="ul" spacing={1} sx={{ m: 0, pl: 2.25 }} data-refresh-issues>
    {groups.slice(0, MAX_GROUPS).map((group) => <Box component="li" key={`${group.area}${group.reason}${group.fix}`}>
      <Typography component="span" sx={{ display: 'block', fontSize: 13, fontWeight: 650, lineHeight: 1.4 }}>{REFRESH_AREA_LABEL[group.area]}: {subjectList(group.subjects)}{group.expected ? ' (pominięte celowo)' : ''}</Typography>
      <Typography component="span" sx={{ display: 'block', fontSize: 12.5, lineHeight: 1.45 }}>Dlaczego: {group.reason}</Typography>
      <Typography component="span" sx={{ display: 'block', fontSize: 12.5, lineHeight: 1.45 }}>Co zrobić: {group.fix}</Typography>
    </Box>)}
    {hidden > 0 && <Box component="li" sx={{ fontSize: 12.5 }}>i jeszcze {hidden} {hidden === 1 ? 'przyczyna' : 'inne przyczyny'}</Box>}
  </Stack>;
}

/** Napis z powodami po najechaniu i po wejściu klawiaturą; bez powodów zostaje zwykłym tekstem. */
export function RefreshIssuesTip({ issues, placement = 'top', children }: { issues: readonly RefreshIssue[]; placement?: 'top' | 'right' | 'bottom'; children: ReactNode }): JSX.Element {
  if (!issues.length) return <>{children}</>;
  return <Tooltip arrow describeChild placement={placement} title={<RefreshIssueList issues={issues} />} componentsProps={{ tooltip: { sx: { maxWidth: 400, p: 1.5, bgcolor: '#2b302e' } }, arrow: { sx: { color: '#2b302e' } } }}>
    <ButtonBase data-refresh-reasons sx={{ font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'help', borderRadius: 0.5, textDecoration: 'underline dotted', textUnderlineOffset: '3px', '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>{children}</ButtonBase>
  </Tooltip>;
}
