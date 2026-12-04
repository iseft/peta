import { Injectable } from '@nestjs/common';
import type { EncryptedRecordDTO, RecordsBatchDTO } from '@teresa/shared';
import { ValidationError } from '../common/exceptions/validation-error';
import { RecordsRepository } from './records.repository';

// Stores what the app encrypted, without being able to read it (ADR 0004).
@Injectable()
export class RecordsService {
  constructor(private readonly records: RecordsRepository) {}

  async findRecords(userId: string): Promise<EncryptedRecordDTO[]> {
    const records = await this.records.findRecords(userId);
    return records.map((record) => ({
      id: record.id,
      kind: record.kind,
      schemaVersion: record.schemaVersion,
      ciphertext: record.ciphertext,
      updatedAt: record.updatedAt.toISOString(),
    }));
  }

  async updateRecords(userId: string, batch: RecordsBatchDTO): Promise<void> {
    const putIds = new Set(batch.put.map((record) => record.id));
    if (putIds.size !== batch.put.length) {
      throw new ValidationError('A record appears twice in the batch');
    }
    if (batch.delete.some((id) => putIds.has(id))) {
      throw new ValidationError('A record cannot be written and deleted');
    }
    await this.records.updateRecords(userId, batch.put, batch.delete);
  }
}
