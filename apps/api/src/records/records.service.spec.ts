import { ValidationError } from '../common/exceptions/validation-error';
import type { RecordsRepository } from './records.repository';
import { RecordsService } from './records.service';

const record = {
  id: '6f1c7a52-8a43-4c1e-9e57-0a4f0f6d2b11',
  kind: 'budgetItem',
  schemaVersion: 1,
  ciphertext: 'A'.repeat(56),
};

describe('RecordsService', () => {
  let repository: { findRecords: jest.Mock; updateRecords: jest.Mock };
  let service: RecordsService;

  beforeEach(() => {
    repository = { findRecords: jest.fn(), updateRecords: jest.fn() };
    service = new RecordsService(repository as unknown as RecordsRepository);
  });

  it('returns the ciphertext as stored, with an ISO timestamp', async () => {
    repository.findRecords.mockResolvedValue([
      { ...record, userId: 'u1', updatedAt: new Date('2026-12-02T10:00:00Z') },
    ]);

    await expect(service.findRecords('u1')).resolves.toEqual([
      { ...record, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
  });

  it('writes a batch for the caller only', async () => {
    await service.updateRecords('u1', { put: [record], delete: [] });

    expect(repository.updateRecords).toHaveBeenCalledWith('u1', [record], []);
  });

  it('refuses a record that is both written and deleted', async () => {
    await expect(
      service.updateRecords('u1', { put: [record], delete: [record.id] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(repository.updateRecords).not.toHaveBeenCalled();
  });

  it('refuses the same record twice', async () => {
    await expect(
      service.updateRecords('u1', { put: [record, record], delete: [] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
