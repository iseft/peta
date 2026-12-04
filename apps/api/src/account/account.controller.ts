import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  changePasswordSchema,
  recoveryFinishSchema,
  recoveryStartSchema,
  registerSchema,
  replaceRecoveryKeySchema,
  type ChangePasswordDTO,
  type RecoveryFinishDTO,
  type RecoveryStartDTO,
  type RecoveryStartResultDTO,
  type RegisterDTO,
  type ReplaceRecoveryKeyDTO,
  type VaultDTO,
} from '@teresa/shared';
import { Public } from '../auth/decorators/public.decorator';
import { UserId } from '../auth/decorators/user-id.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AccountService } from './account.service';

// Unauthenticated routes get a tight limit: they answer to guesses.
const PUBLIC_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Public()
  @Throttle(PUBLIC_LIMIT)
  @Post('register')
  @HttpCode(HttpStatus.NO_CONTENT)
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterDTO,
  ): Promise<void> {
    return this.account.register(body);
  }

  @Get('vault')
  getVault(@UserId() userId: string): Promise<VaultDTO> {
    return this.account.getVault(userId);
  }

  @Throttle(PUBLIC_LIMIT)
  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @UserId() userId: string,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordDTO,
  ): Promise<void> {
    return this.account.changePassword(userId, body);
  }

  @Throttle(PUBLIC_LIMIT)
  @Post('recovery-key')
  @HttpCode(HttpStatus.NO_CONTENT)
  replaceRecoveryKey(
    @UserId() userId: string,
    @Body(new ZodValidationPipe(replaceRecoveryKeySchema))
    body: ReplaceRecoveryKeyDTO,
  ): Promise<void> {
    return this.account.replaceRecoveryKey(userId, body);
  }

  @Public()
  @Throttle(PUBLIC_LIMIT)
  @Post('recovery/start')
  @HttpCode(HttpStatus.OK)
  startRecovery(
    @Body(new ZodValidationPipe(recoveryStartSchema)) body: RecoveryStartDTO,
  ): Promise<RecoveryStartResultDTO> {
    return this.account.startRecovery(body);
  }

  @Public()
  @Throttle(PUBLIC_LIMIT)
  @Post('recovery/finish')
  @HttpCode(HttpStatus.NO_CONTENT)
  finishRecovery(
    @Body(new ZodValidationPipe(recoveryFinishSchema)) body: RecoveryFinishDTO,
  ): Promise<void> {
    return this.account.finishRecovery(body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteAccount(@UserId() userId: string): Promise<void> {
    return this.account.deleteAccount(userId);
  }
}
