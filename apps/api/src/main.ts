import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp } from './app-setup';

async function bootstrap() {
  // Better Auth reads its own request bodies, so Nest's parser is added in
  // setupApp after the auth routes rather than in front of everything.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.enableShutdownHooks();
  setupApp(app);

  await app.listen(process.env.PORT ?? 3000);
  Logger.log(`Server is running on port ${process.env.PORT ?? 3000}`);
}
void bootstrap();
