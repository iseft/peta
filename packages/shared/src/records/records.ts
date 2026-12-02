import { z } from 'zod';
import { budgetItemSchema } from '../budget/budget.dto';
import { subcategoryNameSchema } from '../categories/categories.dto';
import {
  amountMinorSchema,
  dateOnlySchema,
  supportedCurrencySchema,
} from '../money/money.dto';

// What the app encrypts into an Encrypted Record (ADR 0004). The server only
// ever sees `kind` and `schemaVersion`; every field below is ciphertext to it.

export const emergencyFundTargetMonthsSchema = z.number().int().min(0).max(60);

export const openingBalanceSchema = z.object({
  amountMinor: amountMinorSchema,
  currency: supportedCurrencySchema,
  date: dateOnlySchema,
  rateToDefault: z.number().positive(),
});
export type OpeningBalance = z.infer<typeof openingBalanceSchema>;

// One per user, written by onboarding: its existence means onboarded.
export const profileRecordSchema = z.object({
  name: z.string().trim().max(100).nullable(),
  defaultCurrency: supportedCurrencySchema,
  openingBalance: openingBalanceSchema,
  emergencyFundTargetMonths: emergencyFundTargetMonthsSchema,
});
export type ProfileRecord = z.infer<typeof profileRecordSchema>;

export const paymentDetailRecordSchema = z.object({
  label: z.string().trim().min(1).max(60),
  holderName: z.string().trim().max(100).nullable(),
  // Account number, IBAN or payment handle, exactly as the user typed it.
  value: z.string().trim().min(1).max(100),
  position: z.number().int(),
});
export type PaymentDetailRecord = z.infer<typeof paymentDetailRecordSchema>;

export const subcategoryRecordSchema = z.object({
  categoryId: z.string().min(1),
  name: subcategoryNameSchema,
  archivedAt: z.iso.datetime().nullable(),
});
export type SubcategoryRecord = z.infer<typeof subcategoryRecordSchema>;

export const budgetItemRecordSchema = budgetItemSchema.omit({ id: true });
export type BudgetItemRecord = z.infer<typeof budgetItemRecordSchema>;

export const RECORD_SCHEMAS = {
  profile: profileRecordSchema,
  paymentDetail: paymentDetailRecordSchema,
  subcategory: subcategoryRecordSchema,
  budgetItem: budgetItemRecordSchema,
} as const;

export type RecordKind = keyof typeof RECORD_SCHEMAS;
export type RecordData<K extends RecordKind> = z.infer<
  (typeof RECORD_SCHEMAS)[K]
>;

// Bump a kind's version when its fields change, and teach the app to upgrade
// older versions on read: the server cannot migrate what it cannot read.
export const RECORD_SCHEMA_VERSIONS: Record<RecordKind, number> = {
  profile: 1,
  paymentDetail: 1,
  subcategory: 1,
  budgetItem: 1,
};

export function isRecordKind(kind: string): kind is RecordKind {
  return kind in RECORD_SCHEMAS;
}
