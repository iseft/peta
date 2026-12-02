import { createVault, encryptRecord, ready } from '@/crypto/vault-crypto';

import { decryptVault, groupCategories } from './vault-data';

const ids = {
  profile: '11111111-1111-4111-8111-111111111111',
  sub: '22222222-2222-4222-8222-222222222222',
  item: '33333333-3333-4333-8333-333333333333',
  future: '44444444-4444-4444-8444-444444444444',
};

describe('decryptVault', () => {
  beforeAll(ready);

  it('decrypts every kind and skips what it cannot read', () => {
    const { dataKey } = createVault('password', 'a@b.c');
    const record = (id: string, kind: string, data: unknown, schemaVersion = 1) => ({
      id,
      kind,
      schemaVersion,
      ciphertext: encryptRecord(dataKey, { id, kind, schemaVersion }, data),
      updatedAt: '2026-12-02T00:00:00.000Z',
    });

    const data = decryptVault(
      [
        record(ids.profile, 'profile', {
          name: null,
          defaultCurrency: 'EUR',
          openingBalance: { amountMinor: 0, currency: 'EUR', date: '2026-12-01', rateToDefault: 1 },
          emergencyFundTargetMonths: 6,
        }),
        record(ids.sub, 'subcategory', { categoryId: 'housing', name: 'Rent', archivedAt: null }),
        record(ids.item, 'budgetItem', {
          subcategoryId: ids.sub,
          name: null,
          amountMinor: 50000,
          currency: 'EUR',
          recurrence: { unit: 'MONTH', interval: 1 },
          startDate: '2026-01-01',
          endDate: null,
          rateToDefault: 1,
        }),
        record(ids.future, 'budgetItem', {}, 2),
        { ...record(ids.future, 'subcategory', { categoryId: 'food', name: 'X', archivedAt: null }), id: ids.item },
      ],
      dataKey,
    );

    expect(data.profile?.defaultCurrency).toBe('EUR');
    expect(data.budgetItems).toEqual([expect.objectContaining({ id: ids.item, amountMinor: 50000 })]);
    expect(data.unreadable).toBe(2);
    expect(groupCategories(data).find((c) => c.id === 'housing')?.subcategories).toHaveLength(1);
  });
});
