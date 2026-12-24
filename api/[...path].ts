import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import helmet from 'helmet';
import { AppModule } from '../src/app.module';

const server = express();
let bootstrapPromise: Promise<void> | undefined;

async function bootstrap() {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      const app = await NestFactory.create(AppModule, new ExpressAdapter(server));
      app.use(helmet());
      app.enableCors({
        origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((origin) => origin.trim()),
        credentials: true,
      });
      app.setGlobalPrefix(process.env.API_PREFIX ?? 'api/v1');
      await app.init();
    })();
  }
  return bootstrapPromise;
}

export default async function handler(req: any, res: any) {
  try {
    await bootstrap();
    return server(req, res);
  } catch (error) {
    console.error('NestJS bootstrap failed', error);
    res.statusCode = 500;
    res.end('Internal server error');
  }
}
