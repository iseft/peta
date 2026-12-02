import { addDays } from '../dates/date-only';
import type { BudgetItemDTO, UpdateBudgetItemDTO } from './budget.dto';

export type BudgetItemFields = Omit<BudgetItemDTO, 'id' | 'rateToDefault'>;

export interface BudgetItemEdit {
  // The edited item, rewritten in place (ended the day before effectiveFrom
  // when the change is split off).
  current: BudgetItemFields;
  // A new item carrying the change from effectiveFrom (ADR 0003), or null.
  successor: BudgetItemFields | null;
}

export class BudgetItemEditError extends Error {}

// With effectiveFrom after the start of a recurring item, the past stays as it
// was: the item ends the day before and a successor starts on that date.
// Without it, the edit corrects the item everywhere.
export function planBudgetItemEdit(
  existing: BudgetItemDTO,
  input: UpdateBudgetItemDTO,
): BudgetItemEdit {
  const { effectiveFrom, ...changes } = input;
  const before: BudgetItemFields = {
    subcategoryId: existing.subcategoryId,
    name: existing.name,
    amountMinor: existing.amountMinor,
    currency: existing.currency,
    recurrence: existing.recurrence,
    startDate: existing.startDate,
    endDate: existing.endDate,
  };
  const merged: BudgetItemFields = {
    subcategoryId: changes.subcategoryId ?? before.subcategoryId,
    name: changes.name === undefined ? before.name : changes.name,
    amountMinor: changes.amountMinor ?? before.amountMinor,
    currency: changes.currency ?? before.currency,
    recurrence:
      changes.recurrence === undefined ? before.recurrence : changes.recurrence,
    startDate: changes.startDate ?? before.startDate,
    endDate: changes.endDate === undefined ? before.endDate : changes.endDate,
  };
  if (merged.endDate && merged.endDate < merged.startDate) {
    throw new BudgetItemEditError('End date must not be before the start date');
  }

  const splits =
    effectiveFrom !== undefined &&
    before.recurrence !== null &&
    effectiveFrom > before.startDate;
  if (!splits) return { current: merged, successor: null };

  if (before.endDate && effectiveFrom > before.endDate) {
    throw new BudgetItemEditError('The item has already ended by then');
  }
  return {
    current: { ...before, endDate: addDays(effectiveFrom, -1) },
    successor: { ...merged, startDate: effectiveFrom },
  };
}
