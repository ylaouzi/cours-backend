import { NestFactory, HttpAdapterHost, Reflector } from '@nestjs/core';
import {
  ClassSerializerInterceptor,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { PrismaClientExceptionFilter } from './common/filters/prisma-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // Every route lives under /api. Static uploads are served by ServeStaticModule
  // and are NOT affected by this prefix -> http://host/uploads/<file>
  app.setGlobalPrefix('api');

  // The client sends the JWT in an Authorization header, not a cookie,
  // so `credentials` is deliberately left off (plan §6.4).
  app.enableCors({
    origin: (config.get<string>('CORS_ORIGIN') ?? 'http://localhost:3001')
      .split(',')
      .map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties not declared in DTOs
      forbidNonWhitelisted: false, // strip silently rather than 400
      transform: true, // auto-transform payloads to DTO instances
    }),
  );

  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );

  // Maps Prisma error codes onto the standard { statusCode, message, error } body.
  app.useGlobalFilters(
    new PrismaClientExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Course App API')
    .setDescription(
      'E-learning platform: catalog, enrollment, lesson progress and quizzes.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  SwaggerModule.setup(
    'api/docs',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
    { swaggerOptions: { persistAuthorization: true } },
  );

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  Logger.log(`API      -> http://localhost:${port}/api`, 'Bootstrap');
  Logger.log(`Swagger  -> http://localhost:${port}/api/docs`, 'Bootstrap');
}

void bootstrap();
