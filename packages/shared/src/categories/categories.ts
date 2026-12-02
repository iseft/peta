import type { BudgetClass, CategoryKind } from './categories.dto';

export interface Category {
  // Permanent slug: Subcategories point at it.
  id: string;
  name: string;
  kind: CategoryKind;
  budgetClass: BudgetClass | null;
  // False for Bank Fees, which only Transactions may use.
  plannable: boolean;
}

// The fixed Categories and their 50/30/20 Budget Classes (docs/mvp-spec.md),
// in display order. Public data, so it ships with the app instead of being
// stored per user.
export const CATEGORIES: readonly Category[] = (
  [
    ['income', 'Income', 'INCOME', null],
    ['housing', 'Housing', 'EXPENSE', 'NEED'],
    ['food', 'Food', 'EXPENSE', 'NEED'],
    ['transport', 'Transport', 'EXPENSE', 'NEED'],
    ['household', 'Household', 'EXPENSE', 'NEED'],
    ['clothing', 'Clothing', 'EXPENSE', 'NEED'],
    ['health', 'Health', 'EXPENSE', 'NEED'],
    ['insurance', 'Insurance', 'EXPENSE', 'NEED'],
    ['debt-repayment', 'Debt Repayment', 'EXPENSE', 'NEED'],
    ['services-subscriptions', 'Services & Subscriptions', 'EXPENSE', 'WANT'],
    ['hobbies', 'Hobbies', 'EXPENSE', 'WANT'],
    ['social', 'Social', 'EXPENSE', 'WANT'],
    ['travel', 'Travel', 'EXPENSE', 'WANT'],
    ['charity', 'Charity', 'EXPENSE', 'WANT'],
    ['other', 'Other', 'EXPENSE', 'WANT'],
    ['saving', 'Saving', 'EXPENSE', 'SAVING'],
    ['bank-fees', 'Bank Fees', 'EXPENSE', null],
  ] as const
).map(([id, name, kind, budgetClass]) => ({
  id,
  name,
  kind,
  budgetClass,
  plannable: id !== 'bank-fees',
}));

export function findCategory(id: string): Category | undefined {
  return CATEGORIES.find((category) => category.id === id);
}
