import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCodeStore } from './oauth/auth-code.store';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/update-profile.dto';
import { JwtPayload } from './types/jwt-payload.type';

const SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private codes: AuthCodeStore,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const hashed = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        password: hashed,
      },
    });

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    /**
     * A Google/Facebook account has no password. bcrypt.compare against null
     * would throw a 500, and any placeholder hash would be a dormant login
     * vector — so this is an explicit branch. It names the provider because
     * "invalid credentials" would be a dead end for someone who never set a
     * password in the first place.
     */
    if (!user.password) {
      throw new UnauthorizedException(
        `This account signs in with ${user.provider ?? 'a social provider'}. Use that button instead.`,
      );
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.buildAuthResponse(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { name: dto.name, bio: dto.bio, avatarUrl: dto.avatarUrl },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
        bio: true,
        createdAt: true,
      },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { password: true, provider: true },
    });

    if (!user.password) {
      throw new UnauthorizedException(
        `This account signs in with ${user.provider ?? 'a social provider'} and has no password to change.`,
      );
    }

    // Knowing the current password is what makes this safe against a
    // hijacked-but-unattended session.
    const matches = await bcrypt.compare(dto.currentPassword, user.password);

    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await bcrypt.hash(dto.newPassword, SALT_ROUNDS) },
    });

    // The existing JWT stays valid: it carries no password material, and
    // forcing a re-login here would be surprising rather than safer.
    return { changed: true };
  }

  /**
   * Trade a single-use OAuth code for a real session. The code is burned by
   * `redeem`, so a replay — from browser history, a log, a shared link —
   * gets nothing.
   */
  async exchangeOAuthCode(code: string) {
    const userId = this.codes.redeem(code);

    if (!userId) {
      throw new UnauthorizedException(
        'That sign-in link has already been used or has expired. Please try again.',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new UnauthorizedException('Account no longer exists');
    }

    return this.buildAuthResponse(user);
  }

  private buildAuthResponse(user: {
    id: string;
    name: string;
    email: string;
    role: import('@prisma/client').Role;
  }) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return {
      accessToken: this.jwt.sign(payload),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }
}
