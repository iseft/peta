import {
  CATEGORIES,
  RECORD_SCHEMAS,
  RECORD_SCHEMA_VERSIONS,
  isRecordKind,
  type BudgetItemDTO,
  type Category,
  type EncryptedRecordDTO,
  type PaymentDetailRecord,
  type ProfileRecord,
  type RecordKind,
  type SubcategoryRecord,
} from '@teresa/shared';

import { decryptRecord } from '@/crypto/vault-crypto';

export type Entity<T> = T & { id: string };

export interface VaultData {
  profile: Entity<ProfileRecord> | null;
  paymentDetails: Entity<PaymentDetailRecord>[];
  subcategories: Entity<SubcategoryRecord>[];
  budgetItems: BudgetItemDTO[];
  // Records this version of the app cannot read: written by a newer version,
  // or damaged. Left untouched on the server.
  unreadable: number;
}

export type CategoryWithSubcategories = Category & {
  subcategories: Entity<SubcategoryRecord>[];
};

export function decryptVault(records: EncryptedRecordDTO[], dataKey: Uint8Array): VaultData {
  const data: VaultData = {
    profile: null,
    paymentDetails: [],
    subcategories: [],
    budgetItems: [],
    unreadable: 0,
  };
  for (const record of records) {
    const entity = readRecord(record, dataKey);
    if (!entity) {
      data.unreadable += 1;
      continue;
    }
    switch (entity.kind) {
      case 'profile':
        data.profile = { id: record.id, ...entity.data };
        break;
      case 'paymentDetail':
        data.paymentDetails.push({ id: record.id, ...entity.data });
        break;
      case 'subcategory':
        data.subcategories.push({ id: record.id, ...entity.data });
        break;
      case 'budgetItem':
        data.budgetItems.push({ id: record.id, ...entity.data });
        break;
    }
  }
  data.paymentDetails.sort((a, b) => a.position - b.position);
  data.subcategories.sort((a, b) => a.name.localeCompare(b.name));
  return data;
}

type ReadRecord = {
  [K in RecordKind]: { kind: K; data: ReturnType<(typeof RECORD_SCHEMAS)[K]['parse']> };
}[RecordKind];

function readRecord(record: EncryptedRecordDTO, dataKey: Uint8Array): ReadRecord | null {
  if (!isRecordKind(record.kind)) return null;
  if (record.schemaVersion > RECORD_SCHEMA_VERSIONS[record.kind]) return null;
  try {
    const plaintext = decryptRecord(dataKey, record, record.ciphertext);
    const parsed = RECORD_SCHEMAS[record.kind].safeParse(plaintext);
    return parsed.success ? ({ kind: record.kind, data: parsed.data } as ReadRecord) : null;
  } catch {
    return null;
  }
}

export function groupCategories(data: VaultData): CategoryWithSubcategories[] {
  return CATEGORIES.map((category) => ({
    ...category,
    subcategories: data.subcategories.filter((s) => s.categoryId === category.id),
  }));
}

export type Subcategory = Entity<SubcategoryRecord>;
