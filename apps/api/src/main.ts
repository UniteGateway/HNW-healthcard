import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';

async function main() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET', 'PHI_ENCRYPTION_KEY']) {
    if (!process.env[k]) throw new Error(`${k} is not set — copy apps/api/.env.example to apps/api/.env`);
  }
  const app = configureApp(await NestFactory.create(AppModule));
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('HNW Platform API')
      .setDescription('HNW — Health & Wealth. Module 29: Healthcare Infrastructure & Resource Rental Marketplace.')
      .setVersion('0.1.0')
      .addCookieAuth('hnw_session')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('api/docs', app, doc);
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`HNW API listening on http://localhost:${port}/api (docs at /api/docs)`);
}
main();
