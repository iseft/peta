import type { BudgetItemDTO } from './budget.dto';
import { BudgetItemEditError, planBudgetItemEdit } from './budget-item-edit';

const rent: BudgetItemDTO = {
  id: 'rent',
  subcategoryId: 'sub-rent',
  name: null,
  amountMinor: 50000,
  currency: 'EUR',
  recurrence: { unit: 'MONTH', interval: 1 },
  startDate: '2026-01-01',
  endDate: null,
  rateToDefault: 1,
};

describe('planBudgetItemEdit', () => {
  it('ends the old item and starts a new one when the change is dated', () => {
    const edit = planBudgetItemEdit(rent, {
      amountMinor: 60000,
      effectiveFrom: '2026-06-01',
    });

    expect(edit.current).toMatchObject({ amountMinor: 50000, endDate: '2026-05-31' });
    expect(edit.successor).toMatchObject({
      amountMinor: 60000,
      startDate: '2026-06-01',
      endDate: null,
    });
  });

  it('corrects the item in place without a date', () => {
    const edit = planBudgetItemEdit(rent, { amountMinor: 60000 });

    expect(edit.current).toMatchObject({ amountMinor: 60000, startDate: '2026-01-01' });
    expect(edit.successor).toBeNull();
  });

  it('corrects in place when the date is not after the start', () => {
    const edit = planBudgetItemEdit(rent, {
      amountMinor: 60000,
      effectiveFrom: '2026-01-01',
    });

    expect(edit.successor).toBeNull();
  });

  it('refuses a date after the item has ended', () => {
    expect(() =>
      planBudgetItemEdit(
        { ...rent, endDate: '2026-03-31' },
        { amountMinor: 1, effectiveFrom: '2026-06-01' },
      ),
    ).toThrow(BudgetItemEditError);
  });

  it('refuses an end date before the start date', () => {
    expect(() => planBudgetItemEdit(rent, { endDate: '2025-12-31' })).toThrow(
      BudgetItemEditError,
    );
  });
});
