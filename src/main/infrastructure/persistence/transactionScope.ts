/** Inactive accounts retain their history; deleted accounts never contribute to financial views. */
export const visibleTransactionScope = { deletedAt: null, account: { deletedAt: null } } as const;
