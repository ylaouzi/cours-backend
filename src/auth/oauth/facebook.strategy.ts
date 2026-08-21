import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type Profile } from 'passport-facebook';
import { AuthProvider } from '@prisma/client';
import { facebookConfig } from './oauth.config';
import { OAuthService, type OAuthProfile } from './oauth.service';

type Done = (error: Error | null, user?: unknown) => void;

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, 'facebook') {
  constructor(private oauth: OAuthService) {
    const config = facebookConfig()!;
    super({
      clientID: config.clientID,
      clientSecret: config.clientSecret,
      callbackURL: config.callbackURL,
      scope: ['email'],
      // Facebook returns almost nothing by default — these fields have to be
      // asked for explicitly or the profile comes back as just an id.
      profileFields: ['id', 'displayName', 'emails', 'photos'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: Done,
  ): Promise<void> {
    try {
      const mapped: OAuthProfile = {
        provider: AuthProvider.FACEBOOK,
        providerId: profile.id,
        email: profile.emails?.[0]?.value ?? null,
        // Facebook only releases an email for a confirmed account, so reaching
        // here with one means it is verified on their side.
        emailVerified: Boolean(profile.emails?.[0]?.value),
        name: profile.displayName ?? null,
        avatarUrl: profile.photos?.[0]?.value ?? null,
      };

      const user = await this.oauth.findOrCreate(mapped);
      done(null, user);
    } catch (error) {
      done(error as Error);
    }
  }
}
