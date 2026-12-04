import {
  CATEGORIES,
  RECORD_SCHEMA_VERSIONS,
  buildMonthlyBudget,
  convertMinor,
  encryptedRecordListSchema,
  exchangeRatesSchema,
  findCategory,
  planBudgetItemEdit,
  type BudgetItemDTO,
  type BudgetItemFields,
  type CreateBudgetItemDTO,
  type RecordData,
  type RecordKind,
  type SupportedCurrency,
  type UpdateBudgetItemDTO,
  type WriteRecordDTO,
} from '@teresa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useMemo } from 'react';

import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { encryptRecord } from '@/crypto/vault-crypto';
import { decryptVault, groupCategories, type VaultData } from '@/vault/vault-data';

// Online-first (ADR 0001), end-to-end encrypted (ADR 0004): the app downloads
// all of the user's Encrypted Records, decrypts them in memory, and computes
// every view from them. Every write re-encrypts and refetches.
export const keys = {
  records: ['records'] as const,
};

export class PlanError extends Error {}

function useVault() {
  const { dataKey } = useSession();
  return useQuery({
    queryKey: keys.records,
    queryFn: async () => decryptVault(await api('/records', encryptedRecordListSchema), dataKey!),
    enabled: !!dataKey,
    staleTime: Infinity,
  });
}

function useVaultSelect<T>(select: (data: VaultData) => T) {
  const vault = useVault();
  const data = useMemo(() => (vault.data ? select(vault.data) : undefined), [vault.data, select]);
  return { ...vault, data };
}

export function useProfile() {
  const { email } = useSession();
  return useVaultSelect(
    useMemo(
      () => (data: VaultData) => ({
        email,
        name: data.profile?.name ?? null,
        defaultCurrency: data.profile?.defaultCurrency ?? null,
        openingBalance: data.profile?.openingBalance ?? null,
        emergencyFundTargetMonths: data.profile?.emergencyFundTargetMonths ?? 6,
        onboarded: data.profile !== null,
        paymentDetails: data.paymentDetails,
        unreadable: data.unreadable,
      }),
      [email],
    ),
  );
}

export function useCategories() {
  return useVaultSelect(groupCategories);
}

const selectBudgetItems = (data: VaultData) => data.budgetItems;
export function useBudgetItems() {
  return useVaultSelect(selectBudgetItems);
}

export function useMonthlyBudget(month: string) {
  return useVaultSelect(
    useMemo(
      () => (data: VaultData) => {
        const currency = data.profile?.defaultCurrency;
        if (!currency) return undefined;
        const subcategories = new Map(data.subcategories.map((s) => [s.id, s]));
        const planned = data.budgetItems.flatMap((item) => {
          const category = findCategory(subcategories.get(item.subcategoryId)?.categoryId ?? '');
          if (!category) return [];
          return [
            {
              budgetItem: item,
              categoryId: category.id,
              categoryKind: category.kind,
              budgetClass: category.budgetClass,
              amountInDefaultMinor: convertMinor(item.amountMinor, item.currency, currency, item.rateToDefault),
            },
          ];
        });
        return buildMonthlyBudget(month, currency, planned, CATEGORIES.map((c) => c.id));
      },
      [month],
    ),
  );
}

// Units of `to` per unit of `from` on `date`, from the day's ECB rates
// (ADR 0002). The server only learns the date.
async function findRate(from: string, to: string, date: string): Promise<number> {
  if (from === to) return 1;
  const { perEuro } = await api(`/exchange-rates/${date}`, exchangeRatesSchema);
  const fromPerEuro = perEuro[from];
  const toPerEuro = perEuro[to];
  if (!fromPerEuro || !toPerEuro) throw new PlanError(`No exchange rate for ${from} on ${date}`);
  return toPerEuro / fromPerEuro;
}

type Put = { [K in RecordKind]: { id?: string; kind: K; data: RecordData<K> } }[RecordKind];

// Encrypts and writes records in one all-or-nothing batch.
function useWriteRecords() {
  const { dataKey } = useSession();
  const queryClient = useQueryClient();
  return async (put: Put[], deleteIds: string[] = []): Promise<string[]> => {
    if (!dataKey) throw new PlanError('Locked');
    const written: WriteRecordDTO[] = put.map((record) => {
      const header = {
        id: record.id ?? Crypto.randomUUID(),
        kind: record.kind,
        schemaVersion: RECORD_SCHEMA_VERSIONS[record.kind],
      };
      return { ...header, ciphertext: encryptRecord(dataKey, header, record.data) };
    });
    await api('/records/batch', null, {
      method: 'POST',
      body: { put: written, delete: deleteIds },
    });
    await queryClient.invalidateQueries({ queryKey: keys.records });
    return written.map((record) => record.id);
  };
}

function useCurrentVault(): () => VaultData {
  const queryClient = useQueryClient();
  return () => {
    const data = queryClient.getQueryData<VaultData>(keys.records);
    if (!data) throw new PlanError('Your data has not loaded yet');
    return data;
  };
}

export interface OnboardingInput {
  defaultCurrency: SupportedCurrency;
  openingBalance: { amountMinor: number; currency: SupportedCurrency; date: string };
  emergencyFundTargetMonths: number;
}

export function useCompleteOnboarding() {
  const write = useWriteRecords();
  return useMutation({
    mutationFn: async (input: OnboardingInput) => {
      const rateToDefault = await findRate(
        input.openingBalance.currency,
        input.defaultCurrency,
        input.openingBalance.date,
      );
      await write([
        {
          kind: 'profile',
          data: {
            name: null,
            defaultCurrency: input.defaultCurrency,
            openingBalance: { ...input.openingBalance, rateToDefault },
            emergencyFundTargetMonths: input.emergencyFundTargetMonths,
          },
        },
      ]);
    },
  });
}

export interface ProfileChanges {
  name?: string | null;
  openingBalance?: { amountMinor: number; currency: SupportedCurrency; date: string };
  emergencyFundTargetMonths?: number;
}

export function useUpdateProfile() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async (changes: ProfileChanges) => {
      const profile = current().profile;
      if (!profile) throw new PlanError('Finish onboarding first');
      const { id, ...data } = profile;
      const openingBalance = changes.openingBalance
        ? {
            ...changes.openingBalance,
            rateToDefault: await findRate(
              changes.openingBalance.currency,
              data.defaultCurrency,
              changes.openingBalance.date,
            ),
          }
        : data.openingBalance;
      await write([
        {
          id,
          kind: 'profile',
          data: {
            ...data,
            name: changes.name === undefined ? data.name : changes.name,
            emergencyFundTargetMonths: changes.emergencyFundTargetMonths ?? data.emergencyFundTargetMonths,
            openingBalance,
          },
        },
      ]);
    },
  });
}

export interface PaymentDetailInput {
  id?: string;
  label: string;
  holderName?: string | null;
  value: string;
}

export function useSavePaymentDetail() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async ({ id, label, holderName, value }: PaymentDetailInput) => {
      const details = current().paymentDetails;
      const position =
        details.find((detail) => detail.id === id)?.position ??
        Math.max(-1, ...details.map((detail) => detail.position)) + 1;
      await write([
        {
          id,
          kind: 'paymentDetail',
          data: { label: label.trim(), holderName: holderName?.trim() || null, value: value.trim(), position },
        },
      ]);
    },
  });
}

export function useDeletePaymentDetail() {
  const write = useWriteRecords();
  return useMutation({ mutationFn: (id: string) => write([], [id]) });
}

export function useCreateSubcategory() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async ({ categoryId, name }: { categoryId: string; name: string }) => {
      const trimmed = name.trim();
      const taken = current().subcategories.some(
        (s) => s.categoryId === categoryId && s.name.toLowerCase() === trimmed.toLowerCase(),
      );
      if (taken) throw new PlanError(`There is already a ${trimmed}`);
      const [id] = await write([
        { kind: 'subcategory', data: { categoryId, name: trimmed, archivedAt: null } },
      ]);
      return { id };
    },
  });
}

export function useUpdateSubcategory() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async ({ id, name, archived }: { id: string; name?: string; archived?: boolean }) => {
      const subcategory = current().subcategories.find((s) => s.id === id);
      if (!subcategory) throw new PlanError('Subcategory not found');
      const { id: _id, ...data } = subcategory;
      await write([
        {
          id,
          kind: 'subcategory',
          data: {
            ...data,
            name: name?.trim() ?? data.name,
            archivedAt:
              archived === undefined
                ? data.archivedAt
                : archived
                  ? (data.archivedAt ?? new Date().toISOString())
                  : null,
          },
        },
      ]);
    },
  });
}

// A Subcategory with history is archived instead of deleted.
export function useDeleteSubcategory() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async (id: string): Promise<{ outcome: 'DELETED' | 'ARCHIVED' }> => {
      const data = current();
      const subcategory = data.subcategories.find((s) => s.id === id);
      if (!subcategory) throw new PlanError('Subcategory not found');
      if (!data.budgetItems.some((item) => item.subcategoryId === id)) {
        await write([], [id]);
        return { outcome: 'DELETED' };
      }
      const { id: _id, ...fields } = subcategory;
      await write([
        {
          id,
          kind: 'subcategory',
          data: { ...fields, archivedAt: fields.archivedAt ?? new Date().toISOString() },
        },
      ]);
      return { outcome: 'ARCHIVED' };
    },
  });
}

function requirePlannable(data: VaultData, subcategoryId: string): void {
  const subcategory = data.subcategories.find((s) => s.id === subcategoryId);
  if (!subcategory) throw new PlanError('Subcategory not found');
  if (subcategory.archivedAt) throw new PlanError('This Subcategory is archived');
  const category = findCategory(subcategory.categoryId);
  if (!category?.plannable) {
    throw new PlanError(`${category?.name ?? 'This Category'} can only be used on Transactions`);
  }
}

export function useSaveBudgetItem() {
  const write = useWriteRecords();
  const current = useCurrentVault();
  return useMutation({
    mutationFn: async (
      input: { id: string; changes: UpdateBudgetItemDTO } | { item: CreateBudgetItemDTO },
    ) => {
      const data = current();
      const defaultCurrency = data.profile?.defaultCurrency;
      if (!defaultCurrency) throw new PlanError('Finish onboarding first');
      const withRate = async (fields: BudgetItemFields, keep?: BudgetItemDTO) => ({
        ...fields,
        rateToDefault:
          keep && keep.currency === fields.currency && keep.startDate === fields.startDate
            ? keep.rateToDefault
            : await findRate(fields.currency, defaultCurrency, fields.startDate),
      });

      if ('item' in input) {
        requirePlannable(data, input.item.subcategoryId);
        const fields = { ...input.item, name: input.item.name ?? null, endDate: input.item.endDate ?? null };
        await write([{ kind: 'budgetItem', data: await withRate(fields) }]);
        return;
      }

      const existing = data.budgetItems.find((item) => item.id === input.id);
      if (!existing) throw new PlanError('Budget Item not found');
      const edit = planBudgetItemEdit(existing, input.changes);
      const target = edit.successor ?? edit.current;
      if (target.subcategoryId !== existing.subcategoryId) requirePlannable(data, target.subcategoryId);
      const puts: Put[] = [{ id: existing.id, kind: 'budgetItem', data: await withRate(edit.current, existing) }];
      if (edit.successor) {
        puts.push({ kind: 'budgetItem', data: await withRate(edit.successor) });
      }
      await write(puts);
    },
  });
}

export function useDeleteBudgetItem() {
  const write = useWriteRecords();
  return useMutation({ mutationFn: (id: string) => write([], [id]) });
}

export type Profile = NonNullable<ReturnType<typeof useProfile>['data']>;
