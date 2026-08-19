import { ArgumentsHost, Catch, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

const ERROR_NAMES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.NOT_FOUND]: 'Not Found',
};

/**
 * Turns Prisma's error codes into the same `{ statusCode, message, error }`
 * body Nest produces for HttpExceptions, so the client only ever parses one
 * error shape (plan §7.1).
 *
 * Without this, a duplicate email or a missing id surfaces as a 500.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaClientExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaClientExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    switch (exception.code) {
      // Unique constraint failed
      case 'P2002': {
        const target: unknown = exception.meta?.target;
        const fields = Array.isArray(target)
          ? target.join(', ')
          : typeof target === 'string'
            ? target
            : 'field';
        return this.send(
          response,
          HttpStatus.CONFLICT,
          `A record with this ${fields} already exists`,
        );
      }

      // Depends on a required record that was not found
      case 'P2025':
        return this.send(
          response,
          HttpStatus.NOT_FOUND,
          (exception.meta?.cause as string) ?? 'Record not found',
        );

      // Foreign key constraint failed
      case 'P2003':
        return this.send(
          response,
          HttpStatus.BAD_REQUEST,
          'Related record does not exist',
        );

      // Required relation violation — e.g. deleting a course that still has enrollments
      case 'P2014':
        return this.send(
          response,
          HttpStatus.CONFLICT,
          'This record is still referenced by other records and cannot be deleted',
        );

      // Value too long for the column
      case 'P2000':
        return this.send(
          response,
          HttpStatus.BAD_REQUEST,
          'Value is too long for one of the fields',
        );

      default:
        this.logger.error(
          `Unhandled Prisma error ${exception.code}`,
          exception.stack,
        );
        return super.catch(exception, host);
    }
  }

  private send(response: Response, statusCode: number, message: string) {
    response.status(statusCode).json({
      statusCode,
      message,
      error: ERROR_NAMES[statusCode] ?? 'Error',
    });
  }
}
