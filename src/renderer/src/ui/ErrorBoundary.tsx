// nawigacja boczna pozostaje sprawna, a użytkownik dostaje czytelny komunikat z akcjami naprawczymi.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import RestartAltOutlinedIcon from '@mui/icons-material/RestartAltOutlined';

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('Błąd renderowania komponentu:', error, info.componentStack);
  }

  private handleRetry = (): void => this.setState({ error: null });

  private handleReload = (): void => window.location.reload();

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <Box
        role="alert"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 1.5,
          minHeight: 320,
          p: 4,
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
          bgcolor: 'background.paper'
        }}
      >
        <ReportProblemOutlinedIcon color="error" sx={{ fontSize: 44 }} />
        <Typography variant="h6">Coś poszło nie tak</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 520 }}>
          Nie udało się wyświetlić tego widoku. Spróbuj ponownie, a jeśli problem się powtórzy — przeładuj aplikację.
        </Typography>
        <Box component="details" sx={{ maxWidth: 520, color: 'text.disabled' }}>
          <Typography component="summary" variant="caption" sx={{ cursor: 'pointer' }}>
            Pokaż szczegóły techniczne
          </Typography>
          <Typography variant="caption" sx={{ display: 'block', mt: 0.75, wordBreak: 'break-word' }}>
            {this.state.error.message}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
          <Button variant="contained" onClick={this.handleRetry}>Spróbuj ponownie</Button>
          <Button variant="outlined" startIcon={<RestartAltOutlinedIcon />} onClick={this.handleReload}>Przeładuj aplikację</Button>
        </Stack>
      </Box>
    );
  }
}
