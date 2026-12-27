import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinanceService, biznesRadarSymbolCandidates, bondAnnualRatesBps, buildPortfolioAccountSeriesFromLedger, calculateDashboardNetWorth, calculateDepositValuation, calculateIrregularSavingValue, calculatePositionSnapshotFromTrades, calculatePositionSnapshotFromXtbClosedLots, categorizationRuleMatchesTransaction, findBiznesRadarSlug, marketRefreshErrorMessage, parseBiznesRadarQuoteHtml, parseBiznesRadarSymbolCatalog, shouldClassifyAsInternalTransfer, stooqSymbolCandidates, yahooSymbolCandidates, xtbCashOperationFingerprint, xtbCashOperationStableExternalId } from './FinanceService';
import { xtbReportRange } from '@domowy-portfel/core/src/xtbReport';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('historia wartości portfela', () => {
  it('rekonstruuje wartość pozycji bez dopisywania fikcyjnych wpłat przy braku historii gotówki', () => {
    const result = buildPortfolioAccountSeriesFromLedger({
      accounts: [{ id: 'pko-tfi', name: 'PKO TFI', currency: 'PLN' }],
      summaries: [{ accountId: 'pko-tfi', totalValue: { amountMinor: '25000', currency: 'PLN' } } as any],
      cashRows: [],
      trades: [
        { accountId: 'pko-tfi', instrumentId: 'fund', side: 'BUY', quantity: '1', priceMinor: 10000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-15T12:00:00Z') },
        { accountId: 'pko-tfi', instrumentId: 'fund', side: 'BUY', quantity: '1', priceMinor: 12000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-02-15T12:00:00Z') }
      ],
      closedInvestments: []
    });
    const january = result.monthly.find((point) => point.period === '2026-01' && point.accountId === 'pko-tfi');
    const february = result.monthly.find((point) => point.period === '2026-02' && point.accountId === 'pko-tfi');
    expect(january?.netDepositsMinor).toBe('0');
    expect(january?.accountValueMinor).toBe('10000');
    expect(february?.netDepositsMinor).toBe('0');
    expect(february?.accountValueMinor).toBe('24000');
  });
});

describe('wartości dashboardu i lokat', () => {
  it('sumuje majątek netto dokładnie z czterech kafelków', () => {
    expect(calculateDashboardNetWorth(8_000n, 170_000n, 200_000n, 60_000n)).toBe(438_000n);
  });

  it('wartość końcowa lokaty jest pomniejszona o podatek Belki', () => {
    const gross = calculateDepositValuation(100_000n, 12, 500, 'END', false);
    const net = calculateDepositValuation(100_000n, 12, 500, 'END', true);
    expect(net.tax).toBeGreaterThan(0n);
    expect(net.value).toBe(gross.value - net.tax);
  });

  it('nalicza odsetki osobno od daty każdej nieregularnej wpłaty', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const older = calculateIrregularSavingValue(100_000n, '2025-01-01T00:00:00Z', 500, now);
    const newer = calculateIrregularSavingValue(100_000n, '2025-07-01T00:00:00Z', 500, now);
    expect(older).toBeGreaterThan(newer);
    expect(older).toBeGreaterThanOrEqual(104_990n);
    expect(older).toBeLessThanOrEqual(105_000n);
  });
});

describe('komunikaty odświeżania cen', () => {
  it('zamienia techniczny kod HTTP na prosty komunikat', () => {
    expect(marketRefreshErrorMessage(new Error('BiznesRadar HTTP 503')))
      .toBe('Nie udało się pobrać danych z BiznesRadar (błąd 503).');
  });

  it('nie pokazuje użytkownikowi szczegółów błędu bazy', () => {
    expect(marketRefreshErrorMessage(new Error('SQLITE_BUSY: database is locked')))
      .toBe('Nie udało się odświeżyć ceny. Spróbuj ponownie za chwilę.');
  });
});

describe('wydajne podsumowania finansów', () => {
  it('dashboard pobiera pełne saldo jako agregat, a wiersze tylko dla potrzebnego zakresu dat', async () => {
    const transaction = {
      groupBy: vi.fn(async () => [{currency:'PLN', _sum: { amountMinor: 10_000n }}]),
      findMany: vi.fn(async () => [{ bookingDate: new Date(), amountMinor: 5_000n, categoryId: null, category: null }])
    };
    const prisma = {
      account: { findMany: vi.fn(async () => [{ id: 'konto' }]) },
      appSetting: { findUnique: vi.fn(async () => null) },
      transaction
    };
    const service = new FinanceService(prisma as any);
    vi.spyOn(service, 'portfolioSummary').mockResolvedValue({ positions: [], fxRatesPln: [{ currency: 'PLN', rate: 1 }] } as any);
    vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
    vi.spyOn(service, 'listBankDeposits').mockResolvedValue([]);

    const result = await service.dashboard();

    expect(result.cashBalance.amountMinor).toBe('10000');
    expect(transaction.groupBy).toHaveBeenCalledTimes(1);
    expect(transaction.findMany).toHaveBeenCalledTimes(2);
    const findManyCalls = transaction.findMany.mock.calls as unknown as Array<[any]>;
    expect(findManyCalls.every(([query]) => query.where.bookingDate)).toBe(true);
  });

  it('przelewy między własnymi kontami nie wchodzą do cashflow ani kategorii, a historia majątku ich nie gubi', async () => {
    const today = new Date();
    const row = (amountMinor: bigint, rest: Record<string, unknown> = {}) => ({ bookingDate: today, currency: 'PLN', amountMinor, amountBaseMinor: null, categoryId: 'k', category: { name: 'K' }, type: amountMinor > 0n ? 'INCOME' : 'EXPENSE', isInternalTransfer: false, ...rest });
    const rows = [
      row(500_000n), row(-120_000n),
      row(-150_000n, { categoryId: 't', category: { name: 'Transfer wewnętrzny' }, type: 'TRANSFER' }),
      row(150_000n, { categoryId: null, category: null, isInternalTransfer: true }),
      // Druga strona przelewu trafiła na rachunek maklerski, więc saldo kont naprawdę spadło.
      row(-200_000n, { categoryId: null, category: null, isInternalTransfer: true })
    ];
    const findMany = vi.fn(async (_query: any) => rows);
    const service = new FinanceService({
      account: { findMany: vi.fn(async () => [{ id: 'konto' }]) },
      appSetting: { findUnique: vi.fn(async () => null) },
      transaction: { groupBy: vi.fn(async () => [{ currency: 'PLN', _sum: { amountMinor: 1_000_000n } }]), findMany }
    } as any);
    vi.spyOn(service, 'portfolioSummary').mockResolvedValue({ positions: [], fxRatesPln: [{ currency: 'PLN', rate: 1 }] } as any);
    vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
    vi.spyOn(service, 'listBankDeposits').mockResolvedValue([]);

    const result = await service.dashboard();

    expect(result.monthlyIncome.amountMinor).toBe('500000');
    expect(result.monthlyExpense.amountMinor).toBe('-120000');
    expect(result.monthlyCashflow.amountMinor).toBe('380000');
    expect(result.expensesByCategory.map((item) => [item.categoryName, item.amountMinor])).toEqual([['K', '120000']]);
    expect(result.expensesByCategoryMonthly.map((item) => item.categoryName)).toEqual(['K']);
    // Baza musi zwrócić pola, po których rozpoznajemy przelew własny.
    for (const [query] of findMany.mock.calls) expect(query.select).toMatchObject({ type: true, isInternalTransfer: true });
    const [previous, current] = result.monthlySeries.slice(-2);
    expect(current).toMatchObject({ incomeMinor: '500000', expenseMinor: '-120000', cashflowMinor: '380000', netWorthMinor: '1000000' });
    // Saldo sprzed miesiąca: 10 000 zł minus wszystkie ruchy na kontach (+1800 zł), razem z przelewami.
    expect(previous?.netWorthMinor).toBe('820000');
  });

  it('raport pomija przelewy między własnymi kontami w sumach, kategoriach i na liście wydatków', async () => {
    const bookingDate = new Date();
    const row = (id: string, amountMinor: bigint, rest: Record<string, unknown> = {}) => ({ id, bookingDate, currency: 'PLN', amountMinor, amountBaseMinor: null, categoryId: 'k', category: { name: 'K' }, account: { name: 'Konto' }, description: id, type: 'EXPENSE', isInternalTransfer: false, ...rest });
    const service = new FinanceService({
      appSetting: { findUnique: async () => null },
      transaction: { findMany: async () => [
        row('pensja', 500_000n, { type: 'INCOME' }), row('zakupy', -120_000n),
        row('na-oszczednosci', -150_000n, { type: 'TRANSFER' }), row('z-konta', 150_000n, { type: 'TRANSFER' }),
        row('splata-karty', -70_000n, { isInternalTransfer: true })
      ] }
    } as any);

    const result = await service.report();

    expect(result.yearly).toEqual([{ year: String(bookingDate.getFullYear()), incomeMinor: '500000', expenseMinor: '-120000', cashflowMinor: '380000' }]);
    expect(result.monthly.at(-1)).toMatchObject({ incomeMinor: '500000', expenseMinor: '-120000', cashflowMinor: '380000' });
    expect(result.categories).toEqual([{ categoryId: 'k', categoryName: 'K', amountMinor: '120000' }]);
    expect(result.categoryMonthly.map((item) => item.amountMinor)).toEqual(['120000']);
    expect(result.categoryTransactions.map((item) => item.id)).toEqual(['zakupy']);
  });

  it('podsumowanie kont grupuje powtarzalne kwoty bez zmiany wyniku', async () => {
    const groupBy = vi.fn()
      .mockResolvedValueOnce([
        { currency: 'PLN', amountMinor: 100n, _count: { _all: 3 } },
        { currency: 'PLN', amountMinor: -20n, _count: { _all: 2 } }
      ])
      .mockResolvedValueOnce([{ currency: 'PLN', amountMinor: 100n, _count: { _all: 1 } }]);
    const prisma = {
      transaction: { groupBy },
      account: { findUnique: vi.fn(async () => ({ currency: 'PLN' })) }
    };
    const service = new FinanceService(prisma as any);

    const result = await service.accountMetrics({ accountId: 'konto' });

    expect(result.freeFunds.amountMinor).toBe('260');
    expect(result.monthCashflow.amountMinor).toBe('100');
    expect(groupBy).toHaveBeenCalledTimes(2);
  });

  it('rozbija saldo miesiąca na wpływy i wypływy, których różnica daje bilans', async () => {
    const groupBy = vi.fn()
      .mockResolvedValueOnce([{ currency: 'PLN', amountMinor: 500n, _count: { _all: 1 } }])
      .mockResolvedValueOnce([
        { currency: 'PLN', amountMinor: 1000n, bookingDate: new Date('2026-11-02'), _count: { _all: 2 } },
        { currency: 'PLN', amountMinor: -300n, bookingDate: new Date('2026-11-05'), _count: { _all: 3 } }
      ]);
    const prisma = { transaction: { groupBy }, account: { findUnique: vi.fn(async () => ({ currency: 'PLN' })) } };
    const result = await new FinanceService(prisma as any).accountMetrics({ accountId: 'konto' });
    expect(result.monthInflow.amountMinor).toBe('2000');
    expect(result.monthOutflow.amountMinor).toBe('900');
    expect(result.monthCashflow.amountMinor).toBe('1100');
  });

  it('accountSummaries: saldo każdego konta w jego walucie i liczba transakcji bez kategorii', async () => {
    const groupBy = vi.fn()
      .mockResolvedValueOnce([
        { accountId: 'a', currency: 'PLN', amountMinor: 1000n, _count: { _all: 2 } },
        { accountId: 'a', currency: 'PLN', amountMinor: -250n, _count: { _all: 1 } },
        { accountId: 'b', currency: 'EUR', amountMinor: 400n, _count: { _all: 1 } }
      ])
      .mockResolvedValueOnce([{ accountId: 'a', _count: { _all: 4 } }]);
    const prisma = {
      transaction: { groupBy },
      account: { findMany: vi.fn(async () => [{ id: 'a', currency: 'PLN' }, { id: 'b', currency: 'EUR' }, { id: 'c', currency: 'PLN' }]) }
    };
    const result = await new FinanceService(prisma as any).accountSummaries();
    expect(result).toEqual([
      { accountId: 'a', balance: { amountMinor: '1750', currency: 'PLN' }, uncategorizedCount: 4 },
      { accountId: 'b', balance: { amountMinor: '400', currency: 'EUR' }, uncategorizedCount: 0 },
      { accountId: 'c', balance: { amountMinor: '0', currency: 'PLN' }, uncategorizedCount: 0 }
    ]);
    const uncategorizedWhere = (groupBy.mock.calls[1] as any[])[0].where;
    expect(uncategorizedWhere.categoryId).toBeNull();
    expect(uncategorizedWhere.type).toEqual({ in: ['EXPENSE', 'INCOME'] });
  });

  it('accountSummaries bez kont nie odpytuje transakcji', async () => {
    const groupBy = vi.fn();
    const prisma = { transaction: { groupBy }, account: { findMany: vi.fn(async () => []) } };
    expect(await new FinanceService(prisma as any).accountSummaries()).toEqual([]);
    expect(groupBy).not.toHaveBeenCalled();
  });

  it('dla karty kredytowej pokazuje zadłużenie oraz środki dostępne z limitu', async () => {
    const prisma = {
      transaction: { groupBy: vi.fn().mockResolvedValueOnce([{ currency: 'PLN', amountMinor: -30_000n, _count: { _all: 1 } }]).mockResolvedValueOnce([]) },
      account: { findUnique: vi.fn(async () => ({ id: 'karta', type: 'CREDIT_CARD', currency: 'PLN' })) },
      appSetting: { findUnique: vi.fn(async () => ({ value: JSON.stringify({ karta: { creditLimitMinor: '100000' } }) })) }
    };
    const result = await new FinanceService(prisma as any).accountMetrics({ accountId: 'karta' });
    expect(result.freeFundsLabel).toBe('Do spłaty');
    expect(result.freeFunds.amountMinor).toBe('30000');
    expect(result.creditCard?.available?.amountMinor).toBe('70000');
  });
});

describe('wynik odświeżania cen', () => {
  it('zwraca pozycję z błędem, gdy nie uda się zapisać pobranej ceny', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('api.nbp.pl')) return new Response(JSON.stringify([{ rates: [] }]), { status: 200 });
      return new Response(JSON.stringify({
        chart: {
          result: [{
            meta: { currency: 'USD', regularMarketPrice: 100, previousClose: 99, regularMarketTime: 1_784_236_800 },
            timestamp: [1_784_150_400, 1_784_236_800],
            indicators: { quote: [{ close: [99, 100] }] }
          }]
        }
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const prisma = {
      instrument: {
        findMany: vi.fn(async () => [{
          id: 'nvda', ticker: 'NVDA', name: 'NVIDIA', currency: 'USD', exchange: 'USA', providerSymbol: 'NVDA', quoteProvider: 'YAHOO'
        }])
      },
      position: { findMany: vi.fn(async () => []) },
      priceQuote: { deleteMany: vi.fn(async () => { throw new Error('SQLITE_BUSY: database is locked'); }) }
    };
    const service = new FinanceService(prisma as any);

    const result = await service.refreshMarketPrices({ instrumentIds: ['nvda'] });

    expect(result.refreshedCount).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ instrumentId: 'nvda', ticker: 'NVDA', status: 'ERROR', price: null });
    expect(result.items[0]?.message).toBe('Nie udało się odświeżyć ceny. Spróbuj ponownie za chwilę.');
  });
});

describe('categorizationRuleMatchesTransaction', () => {
  const transaction = {
    transactionTitle: 'Płatność kartą NETFLIX.COM',
    description: 'Subskrypcja miesięczna',
    operationType: 'Płatność kartą',
    counterpartyName: 'Netflix International B.V.',
    amountMinor: -4999n
  };

  it('reguła opisu nie dopasowuje tekstu występującego wyłącznie u odbiorcy', () => {
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'International B.V.' })).toBe(false);
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'COUNTERPARTY', matchType: 'CONTAINS', pattern: 'International B.V.' })).toBe(true);
  });

  it('reguła kwoty rozpoznaje znak oraz przecinek dziesiętny', () => {
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'AMOUNT', matchType: 'EQUALS', pattern: '-49,99 PLN' })).toBe(true);
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'AMOUNT', matchType: 'EQUALS', pattern: '49,99' })).toBe(false);
  });

  it('dopasowuje typ operacji niezależnie od tytułu i opisu', () => {
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'OPERATION_TYPE', matchType: 'EQUALS', pattern: 'PŁATNOŚĆ KARTĄ' })).toBe(true);
    expect(categorizationRuleMatchesTransaction(transaction, { field: 'DESCRIPTION', matchType: 'EQUALS', pattern: 'Płatność kartą' })).toBe(false);
  });

  it('odrzuca wzorzec Regex z zagnieżdżonym kwantyfikatorem', () => {
    expect(categorizationRuleMatchesTransaction(
      { ...transaction, description: 'aaaaaaaaaaaaaaaa' },
      { field: 'DESCRIPTION', matchType: 'REGEX', pattern: '(a+)+$' }
    )).toBe(false);
  });

  it('rozpoznaje przelew środków bez odbiorcy jako transfer wewnętrzny', () => {
    expect(shouldClassifyAsInternalTransfer({ operationType: 'Przelew środków', counterpartyName: null })).toBe(true);
    expect(shouldClassifyAsInternalTransfer({ operationType: 'PRZELEW SRODKOW', counterpartyName: '' })).toBe(true);
    expect(shouldClassifyAsInternalTransfer({ transactionTitle: 'Przelew środków', counterpartyName: null })).toBe(true);
    expect(shouldClassifyAsInternalTransfer({ operationType: 'Przelew środków', counterpartyName: 'Jan Kowalski' })).toBe(false);
  });
});

describe('automatyczna kategoryzacja transferów', () => {
  it('oznacza przelew środków bez odbiorcy jako transfer wewnętrzny', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const prisma = {
      categorizationRule: { findMany: vi.fn(async () => []), update: vi.fn() },
      category: { findFirst: vi.fn(async () => ({ id: 'transfer-category', name: 'Transfer wewnętrzny', kind: 'TRANSFER', isActive: true })) },
      transaction: {
        findMany: vi.fn(async () => [{ id: 'tx-1', operationType: 'Przelew środków', counterpartyName: null, categoryId: null }]),
        updateMany
      }
    };
    const service = new FinanceService(prisma as any);
    vi.spyOn(service, 'ensureDefaultCategorizationDictionary').mockResolvedValue();

    await service.autoCategorize();

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['tx-1'] } },
      data: { categoryId: 'transfer-category', type: 'TRANSFER', isInternalTransfer: true }
    });
  });

  it('ustawia transfer wewnętrzny, gdy reguła typu operacji prowadzi do kategorii transferowej', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const incrementRule = vi.fn(async () => ({}));
    const prisma = {
      categorizationRule: {
        findMany: vi.fn(async () => [{ id: 'rule-1', field: 'OPERATION_TYPE', matchType: 'EQUALS', pattern: 'Wypłata z bankomatu', categoryId: 'transfer-category', priority: 5, category: { kind: 'TRANSFER' } }]),
        update: incrementRule
      },
      category: { findFirst: vi.fn(async () => ({ id: 'transfer-category', name: 'Transfer wewnętrzny', kind: 'TRANSFER', isActive: true })) },
      transaction: {
        findMany: vi.fn(async () => [{ id: 'tx-2', operationType: 'WYPŁATA Z BANKOMATU', counterpartyName: 'BANK', categoryId: null }]),
        updateMany
      }
    };
    const service = new FinanceService(prisma as any);
    vi.spyOn(service, 'ensureDefaultCategorizationDictionary').mockResolvedValue();

    await service.autoCategorize();

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['tx-2'] } },
      data: { categoryId: 'transfer-category', type: 'TRANSFER', isInternalTransfer: true }
    });
    expect(incrementRule).toHaveBeenCalledWith({ where: { id: 'rule-1' }, data: { hitCount: { increment: 1 } } });
  });
});

describe('lokalny asystent kategoryzacji', () => {
  it('grupuje podobne operacje i proponuje kategorię z zaakceptowanej historii', async () => {
    const prisma = {
      transaction: {
        findMany: vi.fn()
          .mockResolvedValueOnce([{ id: 'new-1', bookingDate: new Date('2026-07-20'), counterpartyName: 'Netflix International B.V.', transactionTitle: 'Abonament', description: 'Netflix', operationType: 'Płatność kartą', amountMinor: -4999n, currency: 'PLN', categoryId: null }])
          .mockResolvedValueOnce([{ id: 'old-1', bookingDate: new Date('2026-06-20'), counterpartyName: 'NETFLIX INTERNATIONAL BV', transactionTitle: 'Abonament', description: 'Netflix', operationType: 'Płatność kartą', amountMinor: -4999n, currency: 'PLN', categoryId: 'subscriptions' }])
      },
      category: { findMany: vi.fn(async () => [{ id: 'subscriptions', name: 'Subskrypcje', isActive: true }]) }
    };
    const service = new FinanceService(prisma as any);

    const groups = await service.suggestCategorization();

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ transactionCount: 1, suggestedCategoryId: 'subscriptions', confidence: 72 });
    expect(groups[0]?.rule).toMatchObject({ field: 'COUNTERPARTY', matchType: 'CONTAINS', pattern: 'NETFLIX INTERNATIONAL' });
  });

  it('przypisuje kategorię wyłącznie do nadal nierozpoznanych transakcji', async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    const prisma = {
      category: { findFirst: vi.fn(async () => ({ id: 'food', name: 'Jedzenie', kind: 'EXPENSE', isActive: true })) },
      categorizationRule: { findMany: vi.fn(async () => []) },
      transaction: { updateMany }
    };
    const service = new FinanceService(prisma as any);

    const result = await service.applyCategorizationSuggestion({ transactionIds: ['a', 'b'], categoryId: 'food', createRule: false, rule: { field: 'COUNTERPARTY', matchType: 'CONTAINS', pattern: 'SKLEP TEST' } });

    expect(result).toEqual({ updatedCount: 2, ruleCreated: false });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b'] }, deletedAt: null, account: { deletedAt: null }, categoryId: null }, data: { categoryId: 'food' } });
  });
});

describe('stooqSymbolCandidates', () => {
  it('sprawdza warianty gieldowe dla tickerow z XTB bez sufiksu', () => {
    expect(stooqSymbolCandidates({ ticker: 'KGH', exchange: null, providerSymbol: 'KGH' })).toEqual([
      'kgh',
      'kgh.pl',
      'kgh.us',
      'kgh.de'
    ]);
  });

  it('mapuje wariant Yahoo GPW na symbol Stooq', () => {
    expect(stooqSymbolCandidates({ ticker: 'KGH', exchange: 'GPW', providerSymbol: 'KGH.WA' })).toContain('kgh.pl');
  });

  it('pomija Stooq dla tickerow USA, bo Stooq zwraca czesto ostatnie zamkniecie zamiast biezacej ceny', () => {
    expect(stooqSymbolCandidates({ ticker: 'NFLX.US', exchange: null, providerSymbol: null })).toEqual([]);
  });

  it('pozwala jawnie wybrac Stooq dla tickerow USA', () => {
    expect(stooqSymbolCandidates({ ticker: 'XYZ', exchange: 'USA', providerSymbol: 'XYZ.US', allowUs: true })).toContain('xyz.us');
  });
});

describe('BiznesRadar', () => {
  it('dopuszcza ticker akcji tylko po jawnym wybraniu BiznesRadar', () => {
    expect(biznesRadarSymbolCandidates({ ticker: 'XYZ', providerSymbol: null })).toEqual([]);
    expect(biznesRadarSymbolCandidates({ ticker: 'XYZ', providerSymbol: null, allowEquities: true })).toEqual(['XYZ']);
  });

  it('odczytuje mapowanie tickera na slug strony', () => {
    const rows = parseBiznesRadarSymbolCatalog('var symbols = [{"shortName":"XYZ","ut":"PRZYKLADOWA","source":"BDM"}];');
    expect(rows).toEqual([{ shortName: 'XYZ', ut: 'PRZYKLADOWA', source: 'BDM' }]);
    expect(findBiznesRadarSlug(rows, 'xyz')).toBe('PRZYKLADOWA');
  });

  it('odczytuje kurs, kurs odniesienia i czas notowania z HTML', () => {
    const quote = parseBiznesRadarQuoteHtml('<time class="q_ch_date" datetime="2026-07-15T09:31:59+0200">09:31</time><table><tr><th>Kurs:</th><td>0.595</td></tr></table><div>Zmiana 1d: +0.030 (+5.31%) 0.565</div>');
    expect(quote?.closeMinor).toBe(60n);
    expect(quote?.previousCloseMinor).toBe(57n);
    expect(quote?.date.toISOString()).toBe('2026-07-15T07:31:59.000Z');
  });
});

describe('yahooSymbolCandidates', () => {
  it('mapuje polskie tickery na sufiks GPW uzywany przez Yahoo', () => {
    expect(yahooSymbolCandidates({ ticker: 'CDR.PL', exchange: null, providerSymbol: null })).toContain('CDR.WA');
    expect(yahooSymbolCandidates({ ticker: 'PKN.WA', exchange: null, providerSymbol: null })).toContain('PKN.WA');
  });

  it('mapuje tickery USA z XTB na symbol Yahoo bez sufiksu', () => {
    expect(yahooSymbolCandidates({ ticker: 'META.US', exchange: null, providerSymbol: null })).toContain('META');
    expect(yahooSymbolCandidates({ ticker: 'NFLX.US', exchange: null, providerSymbol: null })).toContain('NFLX');
  });
});

describe('bondAnnualRatesBps', () => {
  it('dla TOS używa oprocentowania wpisanego przez użytkownika zamiast presetu serii', () => {
    expect(bondAnnualRatesBps('TOS0427', 'TOS', 620)).toEqual([620, 620, 620]);
  });
});

describe('calculatePositionSnapshotFromTrades', () => {
  it('liczy srednia wazona cene zakupu i koszt calej otwartej pozycji', () => {
    const snapshot = calculatePositionSnapshotFromTrades([
      { side: 'BUY', quantity: '10', priceMinor: 1000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-01') },
      { side: 'BUY', quantity: '20', priceMinor: 2000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-02') }
    ]);

    expect(snapshot.status).toBe('OPEN');
    expect(snapshot.quantityScaled).toBe(30000000n);
    expect(snapshot.costMinor).toBe(50000n);
    expect(snapshot.avgPriceMinor).toBe(1667n);
  });

  it('po czesciowej sprzedazy zachowuje koszt pozostalej pozycji dla P/L i zwrotu', () => {
    const snapshot = calculatePositionSnapshotFromTrades([
      { side: 'BUY', quantity: '10', priceMinor: 1000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-01') },
      { side: 'BUY', quantity: '20', priceMinor: 2000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-02') },
      { side: 'SELL', quantity: '5', priceMinor: 2500n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-03') }
    ]);

    expect(snapshot.status).toBe('OPEN');
    expect(snapshot.quantityScaled).toBe(25000000n);
    expect(snapshot.costMinor).toBe(41667n);
    expect(snapshot.avgPriceMinor).toBe(1667n);
    expect(snapshot.realizedPnlMinor).toBe(4167n);
  });
});

describe('calculatePositionSnapshotFromXtbClosedLots', () => {
  it('dla XTB odejmuje koszt konkretnie zamknietych lotow z Closed Positions', () => {
    const trades = [
      { side: 'BUY', quantity: '10', priceMinor: 20000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-05T10:00:00Z') },
      { side: 'BUY', quantity: '5', priceMinor: 20000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-05T10:00:00Z') },
      { side: 'BUY', quantity: '20', priceMinor: 18000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-12T10:00:00Z') },
      { side: 'SELL', quantity: '15', priceMinor: 21000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-02-02T10:00:00Z') },
      { side: 'BUY', quantity: '10', priceMinor: 22000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-02-16T10:00:00Z') }
    ];
    const closedLots = [
      { volume: '10', purchaseValueMinor: 200000n, profitLossMinor: 10000n, closeTime: new Date('2026-02-02T10:00:00Z') },
      { volume: '2', purchaseValueMinor: 40000n, profitLossMinor: 2000n, closeTime: new Date('2026-02-02T10:00:00Z') },
      { volume: '3', purchaseValueMinor: 60000n, profitLossMinor: 3000n, closeTime: new Date('2026-02-02T10:00:00Z') }
    ];

    const snapshot = calculatePositionSnapshotFromXtbClosedLots(trades, closedLots);

    // Zostaje 20 × 180 zł + 10 × 220 zł; średnia ważona ze wszystkich zakupów dałaby inny koszt.
    expect(snapshot.quantityScaled).toBe(30000000n);
    expect(snapshot.costMinor).toBe(580000n);
    expect(snapshot.avgPriceMinor).toBe(19333n);
  });
});


describe('synchronizacja importu operacji gotówkowych XTB', () => {
  it('zachowuje stabilny klucz i rozróżnia powtórzone wiersze w jednym raporcie', () => {
    const fingerprint = xtbCashOperationFingerprint({ rawType: 'Stock purchase', ticker: 'CDR.PL', instrumentName: 'CD Projekt', time: new Date('2026-08-20T10:15:00Z'), amountMinor: -12345n, currency: 'PLN', comment: 'OPEN BUY 1 @ 123.45', product: 'STC' });
    expect(xtbCashOperationStableExternalId(fingerprint, 1)).toBe(xtbCashOperationStableExternalId(fingerprint, 1));
    expect(xtbCashOperationStableExternalId(fingerprint, 2)).not.toBe(xtbCashOperationStableExternalId(fingerprint, 1));
  });
  it('odczytuje pełny zakres raportu i obejmuje cały dzień końcowy', () => {
    const range = xtbReportRange('IKE_12345678_2006-01-01_2026-08-29.xlsx', []);
    expect(range?.from).toBe('2006-01-01T00:00:00.000Z');
    expect(range?.toExclusive).toBe('2026-08-30T00:00:00.000Z');
  });
});

describe('edycja reguły kategoryzacji', () => {
  const setup = () => {
    const current = { id: 'r1', priority: 30, field: 'OPERATION_TYPE', matchType: 'EQUALS', pattern: 'Wpłata gotówki we wpłatomacie', categoryId: 'c-old', isEnabled: true, isLearned: false, hitCount: 0, createdAt: new Date(), updatedAt: new Date() };
    let saved: string | null = null;
    const prisma = {
      categorizationRule: { findUnique: vi.fn(async () => current), update: vi.fn(async ({ data }: any) => ({ ...current, ...data })) },
      category: { findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, name: where.id === 'c-old' ? 'Wpływy' : 'Transfer wewnętrzny', kind: where.id === 'c-old' ? 'INCOME' : 'TRANSFER' })) },
      appSetting: { findUnique: vi.fn(async () => (saved ? { value: saved } : null)), upsert: vi.fn(async ({ create }: any) => { saved = create.value; }) }
    };
    return { prisma, saved: () => (saved ? JSON.parse(saved) as string[] : []) };
  };

  it('zmiana kategorii zapamiętuje starą postać, żeby słownik domyślny jej nie odtworzył (brak duplikatu)', async () => {
    const { prisma, saved } = setup();
    await new FinanceService(prisma as any).updateCategorizationRule({ id: 'r1', categoryId: 'c-new' });
    expect(prisma.categorizationRule.update).toHaveBeenCalledTimes(1);
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatch(/^wp ywy\|income\|operation type\|equals\|wp ata gotowki we wp atomacie$/);
  });

  it('zmiana tylko priorytetu lub stanu nie zapamiętuje usunięcia', async () => {
    const { prisma, saved } = setup();
    await new FinanceService(prisma as any).updateCategorizationRule({ id: 'r1', priority: 5, isEnabled: false, categoryId: 'c-old', pattern: 'Wpłata gotówki we wpłatomacie' });
    expect(saved()).toEqual([]);
    expect(prisma.appSetting.upsert).not.toHaveBeenCalled();
  });
});

describe('dopasowanie reguł: wielkość liter i polskie znaki', () => {
  it('„ł” w regule pasuje do „L” w danych banku i odwrotnie; wielkość liter bez znaczenia', () => {
    const tx = { operationType: 'WPLATA GOTOWKI WE WPLATOMACIE' };
    expect(categorizationRuleMatchesTransaction(tx, { field: 'OPERATION_TYPE', matchType: 'EQUALS', pattern: 'Wpłata gotówki we wpłatomacie' })).toBe(true);
    expect(categorizationRuleMatchesTransaction({ operationType: 'Wpłata gotówki' }, { field: 'OPERATION_TYPE', matchType: 'STARTS_WITH', pattern: 'wplata' })).toBe(true);
  });
});

describe('podgląd reguły kategoryzacji', () => {
  it('liczy pasujące transakcje, te bez kategorii i z inną kategorią; podaje przykłady', async () => {
    const tx = (id: string, operationType: string, categoryId: string | null) => ({ id, operationType, categoryId, bookingDate: new Date('2026-11-0' + id), amountMinor: -5000n, currency: 'PLN', counterpartyName: null, transactionTitle: 'Wpłata', description: null });
    const prisma = { transaction: { findMany: vi.fn(async () => [tx('1', 'WPLATA GOTOWKI WE WPLATOMACIE', null), tx('2', 'Wpłata gotówki we wpłatomacie', 'inna'), tx('3', 'Przelew', null)]) } };
    const r = await new FinanceService(prisma as any).previewCategorizationRule({ field: 'OPERATION_TYPE', matchType: 'EQUALS', pattern: 'Wpłata gotówki we wpłatomacie', categoryId: 'transfer' });
    expect(r).toMatchObject({ matchCount: 2, uncategorizedCount: 1, otherCategoryCount: 1, scanned: 3 });
    expect(r.examples.map(e => e.id)).toEqual(['1', '2']);
  });
  it('pusty wzorzec nie przeszukuje transakcji', async () => {
    const prisma = { transaction: { findMany: vi.fn() } };
    expect((await new FinanceService(prisma as any).previewCategorizationRule({ field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: '  ' })).matchCount).toBe(0);
    expect(prisma.transaction.findMany).not.toHaveBeenCalled();
  });
});
