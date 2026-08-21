import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { AuthProvider, Role, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface OAuthProfile {
  provider: AuthProvider;
  providerId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
}

@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Resolve a provider profile to a local account, in three steps.
   */
  async findOrCreate(profile: OAuthProfile): Promise<User> {
    // 1. Seen this exact provider identity before — the common path.
    const byIdentity = await this.prisma.user.findUnique({
      where: {
        provider_providerId: {
          provider: profile.provider,
          providerId: profile.providerId,
        },
      },
    });

    if (byIdentity) return byIdentity;

    if (!profile.email) {
      // Facebook in particular can return a profile with no email at all (the
      // account has none, or the user declined the scope). Without one there is
      // nothing to key an account on.
      throw new BadRequestException(
        `${profile.provider} did not provide an email address for this account.`,
      );
    }

    // 2. An account already exists for this email.
    const byEmail = await this.prisma.user.findUnique({
      where: { email: profile.email },
    });

    if (byEmail) {
      /**
       * Linking is an account takeover vector if the provider has not verified
       * the address: anyone who can create an account at a sloppy provider
       * claiming victim@example.com would inherit the real account here.
       *
       * So link only on a verified email. Google sends `email_verified`;
       * Facebook only returns an email for a confirmed account, and we still
       * assert it explicitly rather than trusting that.
       */
      if (!profile.emailVerified) {
        this.logger.warn(
          `Refused to link ${profile.provider} identity to existing account: email not verified by the provider`,
        );
        throw new BadRequestException(
          'That email is already registered and your provider has not verified it. Sign in with your password instead.',
        );
      }

      return this.prisma.user.update({
        where: { id: byEmail.id },
        data: {
          provider: profile.provider,
          providerId: profile.providerId,
          // Fill only what is missing — never overwrite a name or avatar the
          // person has already set here.
          avatarUrl: byEmail.avatarUrl ?? profile.avatarUrl,
        },
      });
    }

    // 3. Brand new account. No password is stored: there is nothing to store,
    // and a random placeholder hash would just be a dormant login vector.
    return this.prisma.user.create({
      data: {
        email: profile.email,
        name: profile.name?.trim() || profile.email.split('@')[0],
        provider: profile.provider,
        providerId: profile.providerId,
        avatarUrl: profile.avatarUrl,
        password: null,
        role: Role.STUDENT,
      },
    });
  }
}
