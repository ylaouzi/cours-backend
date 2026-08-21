import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type Profile, type VerifyCallback } from 'passport-google-oauth20';
import { AuthProvider } from '@prisma/client';
import { googleConfig } from './oauth.config';
import { OAuthService, type OAuthProfile } from './oauth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private oauth: OAuthService) {
    // Only constructed when googleConfig() is non-null (see auth.module.ts),
    // so the non-null assertion here is guarded by the provider factory.
    const config = googleConfig()!;
    super({
      clientID: config.clientID,
      clientSecret: config.clientSecret,
      callbackURL: config.callbackURL,
      scope: ['email', 'profile'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const primary = profile.emails?.[0];

      const mapped: OAuthProfile = {
        provider: AuthProvider.GOOGLE,
        providerId: profile.id,
        email: primary?.value ?? null,
        // passport-google-oauth20 types `verified` loosely; Google sends it as
        // a boolean or the string "true" depending on the response shape.
        emailVerified:
          primary?.verified === true || String(primary?.verified) === 'true',
        name: profile.displayName ?? null,
        avatarUrl: profile.photos?.[0]?.value ?? null,
      };

      const user = await this.oauth.findOrCreate(mapped);
      done(null, user);
    } catch (error) {
      done(error as Error, undefined);
    }
  }
}
