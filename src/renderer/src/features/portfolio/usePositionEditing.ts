import { useState } from 'react';
import type { QuoteProviderDto } from '@shared/contracts';
import { trpc } from '../../trpc';

/** Edycja tickerów i źródła notowań, usuwanie pozycji i transakcji (Portfel). Przeniesione z App.tsx bez zmian. */
export function usePositionEditing({ invalidateMoneyData }: { invalidateMoneyData: () => void }) {
  const deleteOpenPosition = trpc.finance.deleteOpenPosition.useMutation({ onSuccess: invalidateMoneyData });
  const deleteTrade = trpc.finance.deleteTrade.useMutation({ onSuccess: invalidateMoneyData });
  const updateInstrument = trpc.finance.updateInstrument.useMutation({ onSuccess: invalidateMoneyData });
  const saveQuote = trpc.finance.saveQuote.useMutation({ onSuccess: invalidateMoneyData });
  const [editingTickerInstrumentId, setEditingTickerInstrumentId] = useState<string | null>(null);
  const [editingTickerValue, setEditingTickerValue] = useState('');
  const [editingProviderSymbol, setEditingProviderSymbol] = useState('');
  const [editingQuoteProvider, setEditingQuoteProvider] = useState<QuoteProviderDto>('AUTO');
  const handleStartTickerEdit = (position: { instrumentId: string; ticker: string; providerSymbol?: string | null; quoteProvider?: QuoteProviderDto }): void => {
    setEditingTickerInstrumentId(position.instrumentId);
    setEditingTickerValue(position.ticker);
    setEditingProviderSymbol(position.providerSymbol || position.ticker);
    setEditingQuoteProvider(position.quoteProvider ?? 'AUTO');
  };
  const handleSaveTicker = (position: { instrumentId: string; name: string }): void => {
    if (!editingTickerValue.trim()) return;
    const nextTicker = editingTickerValue.trim().toUpperCase();
    const nextProviderSymbol = editingProviderSymbol.trim().toUpperCase();
    updateInstrument.mutate({
      id: position.instrumentId,
      ticker: nextTicker,
      providerSymbol: nextProviderSymbol && nextProviderSymbol !== nextTicker ? nextProviderSymbol : null,
      quoteProvider: editingQuoteProvider,
      name: position.name
    }, {
      onSuccess: () => {
        setEditingTickerInstrumentId(null);
        setEditingTickerValue('');
        setEditingProviderSymbol('');
        setEditingQuoteProvider('AUTO');
      }
    });
  };
  const handleDeleteOpenPosition = (position: { id: string; ticker: string; name: string }): void => {
    const label = position.ticker || position.name || 'pozycję';
    if (!window.confirm(`Usunąć ręcznie otwartą pozycję ${label}? Usunięte zostaną transakcje tej pozycji.`)) return;
    deleteOpenPosition.mutate({ id: position.id });
  };
  const handleDeletePositionLot = (lot: { id: string; executedAt: string; quantity: string; originalQuantity?: string }, position: { ticker: string; name: string }): void => {
    const label = position.ticker || position.name || 'pozycje';
    const partial = lot.originalQuantity && Number(lot.originalQuantity) !== Number(lot.quantity);
    if (!window.confirm(`Usunąć oryginalną operację zakupu ${label}: ${lot.originalQuantity ?? lot.quantity} szt. z dnia ${lot.executedAt}?${partial ? ` Pozostała otwarta część wynosi ${lot.quantity} szt. Usunięcie dotyczy całego zakupu, również części już sprzedanej.` : ''}`)) return;
    deleteTrade.mutate({ id: lot.id });
  };
  return { deleteOpenPosition, deleteTrade, updateInstrument, saveQuote, editingTickerInstrumentId, setEditingTickerInstrumentId, editingTickerValue, setEditingTickerValue, editingProviderSymbol, setEditingProviderSymbol, editingQuoteProvider, setEditingQuoteProvider, handleStartTickerEdit, handleSaveTicker, handleDeleteOpenPosition, handleDeletePositionLot };
}
