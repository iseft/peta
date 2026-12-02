import { Reflector } from '@nestjs/core';

// Opts a route out of the session check in AuthGuard.
export const Public = Reflector.createDecorator<boolean>({
  transform: () => true,
});
