import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { User } from '@prisma/client';

/** What JwtStrategy.validate() puts on the request. */
export type AuthenticatedUser = Pick<
  User,
  'id' | 'name' | 'email' | 'role' | 'createdAt'
>;

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
