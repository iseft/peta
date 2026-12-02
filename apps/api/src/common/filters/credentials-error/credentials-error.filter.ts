import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { CredentialsError } from '../../exceptions/credentials-error';

@Catch(CredentialsError)
export class CredentialsErrorFilter implements ExceptionFilter {
  catch(exception: CredentialsError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    response.status(HttpStatus.UNAUTHORIZED).json({
      statusCode: HttpStatus.UNAUTHORIZED,
      message: exception.message,
      error: 'Unauthorized',
    });
  }
}
