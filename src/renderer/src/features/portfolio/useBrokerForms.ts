import { useState } from 'react';
import type { AccountDto, InstrumentTypeDto, QuoteProviderDto, TradeSideDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput } from '../../lib/dates';
import { safeMajorToMinor } from '../../lib/moneyInput';

/** Formularze transakcji giełdowej i operacji gotówkowej brokera (Portfel). Przeniesione z App.tsx bez zmian. */
export function useBrokerForms({ invalidateMoneyData, selectedPortfolioAccount }: { invalidateMoneyData: () => void; selectedPortfolioAccount: AccountDto | null | undefined }) {
  const createTrade = trpc.finance.createTrade.useMutation({ onSuccess: invalidateMoneyData });
  const createBrokerCashOperation = trpc.finance.createBrokerCashOperation.useMutation({ onSuccess: invalidateMoneyData });
  const [ticker, setTicker] = useState('PKN');
  const [instrumentName, setInstrumentName] = useState('ORLEN');
  const [instrumentType, setInstrumentType] = useState<InstrumentTypeDto>('STOCK');
  const [tradeProviderSymbol, setTradeProviderSymbol] = useState('');
  const [tradeQuoteProvider, setTradeQuoteProvider] = useState<QuoteProviderDto>('AUTO');
  const [tradeSide, setTradeSide] = useState<TradeSideDto>('BUY');
  const [quantity, setQuantity] = useState('1');
  const [tradePrice, setTradePrice] = useState('100,00');
  const [tradeDate, setTradeDate] = useState(todayDateInput());
  const [brokerCashOperationType, setBrokerCashOperationType] = useState<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  const [brokerCashOperationDate, setBrokerCashOperationDate] = useState(todayDateInput());
  const [brokerCashOperationAmount, setBrokerCashOperationAmount] = useState('100,00');
  const [brokerCashOperationComment, setBrokerCashOperationComment] = useState('Wpłata gotówki');
  const handleCreateTrade = (): void => {
    const targetAccount = selectedPortfolioAccount;
    if (!targetAccount) return;
    const priceMinor = safeMajorToMinor(tradePrice, targetAccount.currency);
    if (priceMinor === null) return;
    createTrade.mutate({
      accountId: targetAccount.id,
      ticker,
      instrumentName,
      instrumentType,
      providerSymbol: tradeProviderSymbol.trim().toUpperCase() || null,
      quoteProvider: tradeQuoteProvider,
      currency: targetAccount.currency,
      side: tradeSide,
      quantity,
      priceMinor: priceMinor.replace('-', ''),
      commissionMinor: '0',
      taxMinor: '0',
      executedAt: new Date(`${tradeDate}T12:00:00`).toISOString()
    });
  };
  const handleCreateBrokerCashOperation = (): void => {
    const targetAccount = selectedPortfolioAccount;
    if (!targetAccount) return;
    const amountMinorRaw = safeMajorToMinor(brokerCashOperationAmount, targetAccount.currency);
    if (amountMinorRaw === null) return;
    const absoluteMinor = amountMinorRaw.replace('-', '');
    if (absoluteMinor === '0') return;
    const amountMinor = brokerCashOperationType === 'WITHDRAWAL' ? `-${absoluteMinor}` : absoluteMinor;
    createBrokerCashOperation.mutate({
      accountId: targetAccount.id,
      amountMinor,
      currency: targetAccount.currency,
      time: new Date(`${brokerCashOperationDate}T12:00:00`).toISOString(),
      comment: brokerCashOperationComment.trim() || null
    }, {
      onSuccess: () => {
        setBrokerCashOperationAmount('');
        setBrokerCashOperationComment(brokerCashOperationType === 'WITHDRAWAL' ? 'Wypłata gotówki' : 'Wpłata gotówki');
      }
    });
  };
  return { createTrade, createBrokerCashOperation, ticker, setTicker, instrumentName, setInstrumentName, instrumentType, setInstrumentType, tradeProviderSymbol, setTradeProviderSymbol, tradeQuoteProvider, setTradeQuoteProvider, tradeSide, setTradeSide, quantity, setQuantity, tradePrice, setTradePrice, tradeDate, setTradeDate, brokerCashOperationType, setBrokerCashOperationType, brokerCashOperationDate, setBrokerCashOperationDate, brokerCashOperationAmount, setBrokerCashOperationAmount, brokerCashOperationComment, setBrokerCashOperationComment, handleCreateTrade, handleCreateBrokerCashOperation };
}
