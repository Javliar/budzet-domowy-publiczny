import { useState } from 'react';
import type { AccountDto, BrokerTradeImportPreviewDto, BrokerTradeImportResultDto, ImportFileFormatDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { readImportFilePayload } from '../../lib/importFile';

/** Import danych brokera: XTB oraz dowolny plik z mapowaniem kolumn (Portfel). Przeniesione z App.tsx bez zmian. */
export function useBrokerImport({ invalidateMoneyData, utils, selectedPortfolioAccount }: { invalidateMoneyData: () => void; utils: ReturnType<typeof trpc.useContext>; selectedPortfolioAccount: AccountDto | null | undefined }) {
  const [brokerImportPreview, setBrokerImportPreview] = useState<BrokerTradeImportPreviewDto | null>(null);
  const [brokerImportFilePayload, setBrokerImportFilePayload] = useState<{ fileName: string; format: ImportFileFormatDto; text?: string; base64?: string } | null>(null);
  const [brokerImportMappingDraft, setBrokerImportMappingDraft] = useState<BrokerTradeImportPreviewDto['mapping']>(null);
  const [brokerImportResult, setBrokerImportResult] = useState<BrokerTradeImportResultDto | null>(null);
  const [brokerImportAutoFundCash, setBrokerImportAutoFundCash] = useState(false);
  const [brokerImportProfileName, setBrokerImportProfileName] = useState('');
  const importXtb = trpc.finance.importXtb.useMutation({ onSuccess: () => { invalidateMoneyData(); void utils.finance.lastPortfolioImport.invalidate(); } });
  const previewBrokerTradeImport = trpc.finance.previewBrokerTradeImport.useMutation({
    onSuccess: (preview) => {
      setBrokerImportPreview(preview);
      setBrokerImportMappingDraft(preview.mapping);
      if (preview.parserName !== 'Ręczne mapowanie brokera') setBrokerImportProfileName(preview.parserName);
      setBrokerImportResult(null);
    }
  });
  const importBrokerTrades = trpc.finance.importBrokerTrades.useMutation({
    onSuccess: (result) => {
      invalidateMoneyData();
      void utils.finance.lastPortfolioImport.invalidate();
      setBrokerImportResult(result);
      setBrokerImportPreview(null);
      setBrokerImportFilePayload(null);
    }
  });
  const handleXtbImport = async (file: File): Promise<void> => {
    const targetAccount = selectedPortfolioAccount;
    if (!targetAccount) {
      window.alert('Najpierw utwórz i wybierz rachunek brokerski w Portfelu Inwestycyjnym.');
      return;
    }
    const payload = await readImportFilePayload(file);
    if (!payload) return;
    importXtb.mutate({ accountId: targetAccount.id, ...payload });
  };
  const handleBrokerTradeImportFile = async (file: File): Promise<void> => {
    const targetAccount = selectedPortfolioAccount;
    if (!targetAccount) {
      window.alert('Najpierw utwórz i wybierz rachunek brokerski w Portfelu Inwestycyjnym.');
      return;
    }
    const payload = await readImportFilePayload(file);
    if (!payload) return;
    setBrokerImportFilePayload(payload);
    setBrokerImportProfileName((current) => current || `${targetAccount.name} - mapowanie`);
    previewBrokerTradeImport.mutate({ accountId: targetAccount.id, ...payload });
  };
  const handleRefreshBrokerPreview = (): void => {
    if (!selectedPortfolioAccount || !brokerImportFilePayload) return;
    previewBrokerTradeImport.mutate({ accountId: selectedPortfolioAccount.id, ...brokerImportFilePayload, mapping: brokerImportMappingDraft, profileName: brokerImportProfileName });
  };
  const handleConfirmBrokerTradeImport = (): void => {
    const targetAccount = selectedPortfolioAccount;
    if (!targetAccount || !brokerImportFilePayload || !brokerImportMappingDraft) return;
    importBrokerTrades.mutate({
      accountId: targetAccount.id,
      ...brokerImportFilePayload,
      mapping: brokerImportMappingDraft,
      profileName: brokerImportProfileName.trim() || `${targetAccount.name} - mapowanie`,
      autoFundCash: brokerImportAutoFundCash
    });
  };
  return { brokerImportPreview, setBrokerImportPreview, brokerImportFilePayload, setBrokerImportFilePayload, brokerImportMappingDraft, setBrokerImportMappingDraft, brokerImportResult, setBrokerImportResult, brokerImportAutoFundCash, setBrokerImportAutoFundCash, brokerImportProfileName, setBrokerImportProfileName, importXtb, previewBrokerTradeImport, importBrokerTrades, handleXtbImport, handleBrokerTradeImportFile, handleRefreshBrokerPreview, handleConfirmBrokerTradeImport };
}
