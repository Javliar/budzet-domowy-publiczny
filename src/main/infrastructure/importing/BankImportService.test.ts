import { describe, expect, it } from 'vitest';
import { usableSavedMapping } from './BankImportService';

describe('zapisany profil mapowania', () => {
  const base = { operationDate: 'Data transakcji', bookingDate: null, description: 'Opis', counterpartyName: null, transactionTitle: null, operationType: null, amount: null, debit: null, credit: null, currency: 'Waluta', type: null, category: null };
  const columns = ['Data transakcji', 'Opis', 'Obciążenia', 'Uznania', 'Waluta'];

  it('stary błędny profil z kwotą = waluta jest pomijany, a dobry zostaje', () => {
    expect(usableSavedMapping({ ...base, amount: 'Waluta' }, columns)).toBeNull();
    expect(usableSavedMapping({ ...base, amount: 'Waluta', debit: 'Obciążenia', credit: 'Uznania' }, columns)).toMatchObject({ amount: null, debit: 'Obciążenia' });
  });

  it('profil z kolumnami, których nie ma w pliku, jest pomijany', () => {
    expect(usableSavedMapping({ ...base, amount: 'Kwota' }, columns)).toBeNull();
  });
});
