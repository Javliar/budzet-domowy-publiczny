export type MutationLike = any;

export type SavingsFormMode = 'BOND' | 'DEPOSIT' | 'IRREGULAR' | null;

export type NextSavingEnd = {
  date: string;
  label: string;
} | null | undefined;
