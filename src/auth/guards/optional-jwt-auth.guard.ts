import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Never blocks. Attaches `request.user` when a valid token is present and
 * leaves it undefined otherwise, so a public page can show "Continue course"
 * to a signed-in visitor without locking anyone else out.
 *
 * A malformed or expired token is treated as anonymous rather than 401: these
 * are public pages, and they should render regardless. Any route that actually
 * needs an identity must use JwtAuthGuard, not this one.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context) as boolean | Promise<boolean>;
  }

  handleRequest<TUser>(_err: unknown, user: TUser): TUser | undefined {
    return user || undefined;
  }
}
