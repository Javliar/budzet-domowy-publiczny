import type {
  BankInstitutionDto,
  ImportColumnMappingDto,
  ImportFileFormatDto,
  TransactionTypeDto
} from '@shared/types/dto';

export interface ImportRawFile {
  accountId: string;
  institution?: BankInstitutionDto;
  fileName: string;
  format: ImportFileFormatDto;
  text?: string;
  base64?: string;
  mapping?: ImportColumnMappingDto | null;
  profileName?: string | null;
}

export interface RawTable {
  columns: string[];
  rows: Record<string, string>[];
}

export interface ParsedImportRow {
  rowNumber: number;
  operationDate: Date | null;
  bookingDate: Date | null;
  description: string | null;
  rawDescription: string | null;
  counterpartyName: string | null;
  transactionTitle: string | null;
  operationType: string | null;
  amountMinor: bigint | null;
  currency: string | null;
  type: TransactionTypeDto | null;
  categoryName: string | null;
  errors: string[];
}

export interface BankStatementParser {
  readonly institution: BankInstitutionDto;
  readonly name: string;
  detect(table: RawTable): number;
  inferMapping(columns: string[]): ImportColumnMappingDto | null;
  parse(table: RawTable, mapping?: ImportColumnMappingDto | null): ParsedImportRow[];
}
