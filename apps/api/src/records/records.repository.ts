import { Injectable } from '@nestjs/common';
import type { EncryptedRecord } from '@db';
import type { WriteRecordDTO } from '@teresa/shared';
import { PrismaDbService } from '../prisma-db/prisma-db.service';

@Injectable()
export class RecordsRepository {
  constructor(private readonly prisma: PrismaDbService) {}

  findRecords(userId: string): Promise<EncryptedRecord[]> {
    return this.prisma.encryptedRecord.findMany({ where: { userId } });
  }

  // All or nothing, so related records (a split Budget Item) never end up
  // half-written. The key includes userId, so one user can never overwrite
  // another's record whatever id they send.
  async updateRecords(
    userId: string,
    put: WriteRecordDTO[],
    deleteIds: string[],
  ): Promise<void> {
    await this.prisma.$transaction([
      ...put.map(({ id, ...data }) =>
        this.prisma.encryptedRecord.upsert({
          where: { userId_id: { userId, id } },
          create: { userId, id, ...data },
          update: data,
        }),
      ),
      this.prisma.encryptedRecord.deleteMany({
        where: { userId, id: { in: deleteIds } },
      }),
    ]);
  }
}
