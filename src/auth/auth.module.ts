import { Module } from '@nestjs/common';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import type { SignOptions } from 'jsonwebtoken';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { OAuthController } from './oauth/oauth.controller';
import { OAuthService } from './oauth/oauth.service';
import { AuthCodeStore } from './oauth/auth-code.store';
import { GoogleStrategy } from './oauth/google.strategy';
import { FacebookStrategy } from './oauth/facebook.strategy';
import { facebookConfig, googleConfig } from './oauth/oauth.config';

/**
 * Register a social strategy only when its credentials are present.
 *
 * Passport strategies validate their options in the constructor, so an
 * unconfigured one would throw at boot ("OAuth2Strategy requires a clientID")
 * and take the whole API down. Registering conditionally means a server with
 * no OAuth credentials runs exactly as it did before, and `GET
 * /auth/providers` reports the buttons as unavailable.
 */
const socialStrategies = [
  ...(googleConfig() ? [GoogleStrategy] : []),
  ...(facebookConfig() ? [FacebookStrategy] : []),
];

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          // jsonwebtoken types expiresIn as a template literal ("1d", "15m"),
          // which a plain string from config cannot satisfy on its own.
          expiresIn: (config.get<string>('JWT_EXPIRES_IN') ??
            '1d') as SignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController, OAuthController],
  providers: [
    AuthService,
    JwtStrategy,
    OAuthService,
    AuthCodeStore,
    ...socialStrategies,
  ],
  exports: [AuthService],
})
export class AuthModule {}
