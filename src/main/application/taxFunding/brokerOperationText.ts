// Rozpoznawanie opisów operacji brokera (przeniesienia między instytucjami) i dnia operacji w czasie polskim.
export const TRANSFER_WORDS = ['przeniesien', 'przeniesion', 'inna instytucj', 'innej instytucj', 'other institution', 'transfer ike', 'transfer ikze', 'ike transfer', 'ikze transfer'];
/** Wpływ opisany jako przeniesienie z innej instytucji lub rachunku — nie zajmuje limitu wpłat. */
export const isInstitutionTransfer = (o: { rawType?: unknown; comment?: unknown }): boolean => { const text = `${plain(o.rawType)} ${plain(o.comment)}`; return TRANSFER_WORDS.some(w => text.includes(w)); };
export const warsawDay = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
export const plain = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/gi, 'l').toLowerCase();
