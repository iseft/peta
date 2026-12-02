import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountModule } from './account/account.module';
import { AppConfigModule } from './app-config/app-config.module';
import { AuthModule } from './auth/auth.module';
import { CoreModule } from './core/core.module';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';
import { LegalModule } from './legal/legal.module';
import { RecordsModule } from './records/records.module';

@Module({
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60000, limit: 120 }],
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    AppConfigModule,
    CoreModule,
    AuthModule,
    AccountModule,
    RecordsModule,
    ExchangeRatesModule,
    LegalModule,
  ],
})
export class AppModule {}
