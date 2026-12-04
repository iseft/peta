import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  recordsBatchSchema,
  type EncryptedRecordDTO,
  type RecordsBatchDTO,
} from '@teresa/shared';
import { UserId } from '../auth/decorators/user-id.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { RecordsService } from './records.service';

@Controller('records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  findRecords(@UserId() userId: string): Promise<EncryptedRecordDTO[]> {
    return this.records.findRecords(userId);
  }

  @Post('batch')
  @HttpCode(HttpStatus.NO_CONTENT)
  updateRecords(
    @UserId() userId: string,
    @Body(new ZodValidationPipe(recordsBatchSchema)) body: RecordsBatchDTO,
  ): Promise<void> {
    return this.records.updateRecords(userId, body);
  }
}
