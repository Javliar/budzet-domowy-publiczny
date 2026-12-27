import { useState } from 'react';
import { trpc } from '../../trpc';

/** Akcje zakładki Ustawienia: kopie zapasowe, baza danych, profile, preferencje Dashboardu, reset danych. Przeniesione z App.tsx bez zmian. */
export function useSettingsActions({ utils, invalidateMoneyData, setSelectedAccountId }: { utils: ReturnType<typeof trpc.useContext>; invalidateMoneyData: () => void; setSelectedAccountId: (id: string | null) => void }) {
  const createBackup = trpc.finance.createBackup.useMutation({ onSuccess: () => void utils.finance.listBackups.invalidate() });
  const createDemoBackup = trpc.finance.createDemoBackup.useMutation({ onSuccess: () => void utils.finance.listBackups.invalidate() });
  const restoreBackup = trpc.finance.restoreBackup.useMutation({ onSuccess: () => void utils.finance.listBackups.invalidate() });
  const deleteBackup = trpc.finance.deleteBackup.useMutation({ onSuccess: () => { void utils.finance.listBackups.invalidate(); void utils.finance.backupSchedule.invalidate(); } });
  const exportPortableBackup = trpc.finance.exportPortableBackup.useMutation();
  const importPortableBackup = trpc.finance.importPortableBackup.useMutation();
  const updateBackupSchedule = trpc.finance.updateBackupSchedule.useMutation({ onSuccess: () => void utils.finance.backupSchedule.invalidate() });
  const saveDashboardSettings = trpc.finance.saveDashboardSettings.useMutation({ onSuccess: () => { void utils.finance.dashboardSettings.invalidate(); void utils.finance.dashboard.invalidate(); } });
  const renameProfile = trpc.system.renameProfile.useMutation({ onSuccess: () => void utils.system.profiles.invalidate() });
  const deleteProfile = trpc.system.deleteProfile.useMutation({ onSuccess: () => void utils.system.profiles.invalidate() });
  const chooseDatabasePath = trpc.system.chooseDatabasePath.useMutation({
    onSuccess: () => {
      void utils.system.databaseLocation.invalidate();
      void utils.system.profiles.invalidate();
    }
  });
  const clearAccountTransactions = trpc.finance.clearAccountTransactions.useMutation({ onSuccess: invalidateMoneyData });
  const resetAllData = trpc.finance.resetAllData.useMutation({ onSuccess: () => { setSelectedAccountId(null); invalidateMoneyData(); } });
  const [newProfileName, setNewProfileName] = useState('');
  const [resetPhrase, setResetPhrase] = useState('');
  return { createBackup, createDemoBackup, restoreBackup, deleteBackup, exportPortableBackup, importPortableBackup, updateBackupSchedule, saveDashboardSettings, renameProfile, deleteProfile, chooseDatabasePath, clearAccountTransactions, resetAllData, newProfileName, setNewProfileName, resetPhrase, setResetPhrase };
}
