import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

type LockScreenProps = {
  checking: boolean;
  checkError: string | null;
  passwordEnabled: boolean;
  unlocking: boolean;
  unlockError: string | null;
  onUnlock: (password: string) => void;
};

/** Ekran blokady przed odblokowaniem aplikacji hasłem. Hasło żyje tylko w tym komponencie. */
export function LockScreen({ checking, checkError, passwordEnabled, unlocking, unlockError, onUnlock }: LockScreenProps): JSX.Element {
  const [password, setPassword] = useState('');
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        bgcolor: 'background.default',
        p: 2
      }}
    >
      <Card variant="outlined" sx={{ width: '100%', maxWidth: 420 }}>
        <CardHeader title="Budżet Domowy" subheader="Odblokuj aplikację, aby przejść do danych." />
        <CardContent>
          {checking && (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <CircularProgress size={20} />
              <Typography variant="body2" color="text.secondary">Sprawdzam zabezpieczenia aplikacji.</Typography>
            </Stack>
          )}
          {checkError && <Alert severity="error">{checkError}</Alert>}
          {passwordEnabled && (
            <Box
              component="form"
              onSubmit={(event) => {
                event.preventDefault();
                if (password) onUnlock(password);
              }}
            >
              <Stack spacing={2}>
                <TextField
                  label="Hasło"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoFocus
                  fullWidth
                />
                <Button type="submit" variant="contained" disabled={!password || unlocking}>
                  Odblokuj
                </Button>
                {unlockError && <Alert severity="error">{unlockError}</Alert>}
              </Stack>
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
