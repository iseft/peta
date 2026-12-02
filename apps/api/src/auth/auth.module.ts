import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppConfigService } from '../app-config/app-config.service';
import { PrismaDbService } from '../prisma-db/prisma-db.service';
import { AUTH } from './auth.tokens';
import { createAuth } from './better-auth';
import { CredentialsClient } from './credentials.client';
import { AuthGuard } from './guards/auth.guard';

@Global()
@Module({
  providers: [
    {
      provide: AUTH,
      inject: [PrismaDbService, AppConfigService],
      useFactory: (prisma: PrismaDbService, config: AppConfigService) =>
        createAuth(prisma, {
          secret: config.authSecret,
          baseURL: config.authUrl,
        }),
    },
    CredentialsClient,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AUTH, CredentialsClient],
})
export class AuthModule {}
