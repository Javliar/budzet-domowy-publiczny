import { useState } from 'react';
import { trpc } from '../../trpc';

/** Ustawianie i usuwanie hasła aplikacji (Ustawienia → Profile). Przeniesione z App.tsx bez zmian. */
export function useAppPasswordForms({ utils, setAppUnlocked }: { utils: ReturnType<typeof trpc.useContext>; setAppUnlocked: (value: boolean) => void }) {
  const [newAppPassword, setNewAppPassword] = useState('');
  const [newAppPasswordRepeat, setNewAppPasswordRepeat] = useState('');
  const [clearAppPasswordValue, setClearAppPasswordValue] = useState('');
  const setAppPassword = trpc.system.setAppPassword.useMutation({
    onSuccess: () => {
      setNewAppPassword('');
      setNewAppPasswordRepeat('');
      setAppUnlocked(true);
      void utils.system.securityStatus.invalidate();
    }
  });
  const clearAppPassword = trpc.system.clearAppPassword.useMutation({
    onSuccess: () => {
      setClearAppPasswordValue('');
      setAppUnlocked(true);
      void utils.system.securityStatus.invalidate();
    }
  });
  return { newAppPassword, setNewAppPassword, newAppPasswordRepeat, setNewAppPasswordRepeat, clearAppPasswordValue, setClearAppPasswordValue, setAppPassword, clearAppPassword };
}
