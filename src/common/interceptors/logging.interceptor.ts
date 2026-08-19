import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const { method, originalUrl } = http.getRequest<Request>();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () =>
          this.log(
            method,
            originalUrl,
            http.getResponse<Response>().statusCode,
            startedAt,
          ),
        error: (err: unknown) =>
          this.log(
            method,
            originalUrl,
            err instanceof HttpException ? err.getStatus() : 500,
            startedAt,
          ),
      }),
    );
  }

  private log(method: string, url: string, status: number, startedAt: number) {
    this.logger.log(`${method} ${url} ${status} - ${Date.now() - startedAt}ms`);
  }
}
