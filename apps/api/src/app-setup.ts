import { INestApplication } from '@nestjs/common';
import express from 'express';
import helmet from 'helmet';
import { AUTH } from './auth/auth.tokens';
import { createAuthHandler, type Auth } from './auth/better-auth';
import { ConflictErrorFilter } from './common/filters/conflict-error/conflict-error.filter';
import { CredentialsErrorFilter } from './common/filters/credentials-error/credentials-error.filter';
import { NotFoundErrorFilter } from './common/filters/not-found-error/not-found-error.filter';
import { ValidationErrorFilter } from './common/filters/validation-error/validation-error.filter';

// No CORS: the only client is the mobile app, which is not a browser origin.
export function setupApp(app: INestApplication): void {
  const server = app.getHttpAdapter().getInstance() as express.Application;
  server.set('trust proxy', 1);
  app.use(helmet());
  // Before the JSON parser, which would consume the body Better Auth reads.
  server.all('/api/auth/{*path}', createAuthHandler(app.get<Auth>(AUTH)));
  // Room for a batch of 200 records.
  app.use(express.json({ limit: '1mb' }));

  app.setGlobalPrefix('api');

  app.useGlobalFilters(
    new ValidationErrorFilter(),
    new ConflictErrorFilter(),
    new NotFoundErrorFilter(),
    new CredentialsErrorFilter(),
  );
}
