import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { facebookConfig, googleConfig } from './oauth.config';

/**
 * Passport throws "Unknown authentication strategy" if the strategy was never
 * registered, which surfaces as an opaque 500. When a provider simply is not
 * configured, say so.
 */
function guardFor(name: 'google' | 'facebook', configured: () => boolean) {
  @Injectable()
  class ConfiguredAuthGuard extends AuthGuard(name) {
    canActivate(context: ExecutionContext) {
      if (!configured()) {
        throw new ServiceUnavailableException(
          `${name} sign-in is not configured on this server.`,
        );
      }
      return super.canActivate(context);
    }
  }

  return ConfiguredAuthGuard;
}

export class GoogleAuthGuard extends guardFor(
  'google',
  () => googleConfig() !== null,
) {}

export class FacebookAuthGuard extends guardFor(
  'facebook',
  () => facebookConfig() !== null,
) {}
