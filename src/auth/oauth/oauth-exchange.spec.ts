import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthService } from '../auth.service';
import { AuthCodeStore } from './auth-code.store';
import type { PrismaService } from '../../prisma/prisma.service';
import type { JwtService } from '@nestjs/jwt';

/**
 * The success path of the OAuth handoff, end to end through the real code
 * store: issue a code the way the callback does, then exchange it the way the
 * SPA does.
 */
describe('AuthService.exchangeOAuthCode', () => {
  const account = {
    id: 'user-1',
    name: 'Ada',
    email: 'ada@example.com',
    role: Role.STUDENT,
  };

  function build() {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(account) },
    } as unknown as PrismaService;

    const jwt = { sign: jest.fn().mockReturnValue('signed.jwt.token') } as unknown as JwtService;

    // The real store, not a mock — single-use is the property under test.
    const codes = new AuthCodeStore();
    const service = new AuthService(prisma, jwt, codes);

    return { service, codes };
  }

  it('exchanges a freshly issued code for a session', async () => {
    const { service, codes } = build();
    const code = codes.issue(account.id);

    const result = await service.exchangeOAuthCode(code);

    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.user).toEqual({
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
    });
  });

  it('refuses the same code a second time', async () => {
    const { service, codes } = build();
    const code = codes.issue(account.id);

    await service.exchangeOAuthCode(code);

    // The reason a code rides in the URL instead of the JWT: a replay from
    // history, a log, or a shared link is worth nothing.
    await expect(service.exchangeOAuthCode(code)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('refuses a code that was never issued', async () => {
    const { service } = build();

    await expect(
      service.exchangeOAuthCode('not-a-real-code'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a valid code whose account has since been deleted', async () => {
    const { service, codes } = build();
    const code = codes.issue(account.id);

    (
      service as unknown as { prisma: { user: { findUnique: jest.Mock } } }
    ).prisma.user.findUnique.mockResolvedValueOnce(null);

    await expect(service.exchangeOAuthCode(code)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
