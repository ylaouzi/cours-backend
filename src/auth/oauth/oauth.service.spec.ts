import { BadRequestException } from '@nestjs/common';
import { AuthProvider } from '@prisma/client';
import { OAuthService, type OAuthProfile } from './oauth.service';
import type { PrismaService } from '../../prisma/prisma.service';

const profile = (over: Partial<OAuthProfile> = {}): OAuthProfile => ({
  provider: AuthProvider.GOOGLE,
  providerId: 'g-1',
  email: 'someone@example.com',
  emailVerified: true,
  name: 'Some One',
  avatarUrl: null,
  ...over,
});

function build({
  byIdentity = null,
  byEmail = null,
}: { byIdentity?: unknown; byEmail?: unknown } = {}) {
  const user = {
    findUnique: jest
      .fn()
      // First call looks up the provider identity, second the email.
      .mockResolvedValueOnce(byIdentity)
      .mockResolvedValueOnce(byEmail),
    create: jest.fn((args: { data: unknown }) => Promise.resolve(args.data)),
    update: jest.fn((args: { data: unknown }) => Promise.resolve(args.data)),
  };
  const prisma = { user } as unknown as PrismaService;
  return { service: new OAuthService(prisma), user };
}

describe('OAuthService.findOrCreate', () => {
  it('returns the existing account for a known provider identity', async () => {
    const existing = { id: 'u1', email: 'someone@example.com' };
    const { service, user } = build({ byIdentity: existing });

    await expect(service.findOrCreate(profile())).resolves.toBe(existing);
    expect(user.create).not.toHaveBeenCalled();
  });

  it('creates a new account with no password', async () => {
    const { service, user } = build();

    const created = (await service.findOrCreate(profile())) as {
      password: string | null;
      provider: AuthProvider;
    };

    expect(user.create).toHaveBeenCalled();
    // A placeholder hash would be a dormant login vector.
    expect(created.password).toBeNull();
    expect(created.provider).toBe(AuthProvider.GOOGLE);
  });

  it('links to an existing account when the provider verified the email', async () => {
    const existing = { id: 'u1', email: 'someone@example.com', avatarUrl: null };
    const { service, user } = build({ byEmail: existing });

    await service.findOrCreate(profile({ avatarUrl: 'http://img/a.png' }));

    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' } }),
    );
    expect(user.create).not.toHaveBeenCalled();
  });

  it('REFUSES to link when the provider has not verified the email', async () => {
    // The takeover vector: register victim@example.com at a provider that does
    // not verify addresses, and linking would hand over the real account.
    const existing = { id: 'victim', email: 'someone@example.com' };
    const { service, user } = build({ byEmail: existing });

    await expect(
      service.findOrCreate(profile({ emailVerified: false })),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(user.update).not.toHaveBeenCalled();
    expect(user.create).not.toHaveBeenCalled();
  });

  it('never overwrites an avatar the user already set', async () => {
    const existing = {
      id: 'u1',
      email: 'someone@example.com',
      avatarUrl: 'http://img/mine.png',
    };
    const { service, user } = build({ byEmail: existing });

    await service.findOrCreate(profile({ avatarUrl: 'http://img/google.png' }));

    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ avatarUrl: 'http://img/mine.png' }),
      }),
    );
  });

  it('rejects a profile with no email', async () => {
    const { service } = build();

    await expect(
      service.findOrCreate(profile({ email: null })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('falls back to the email local-part when the provider sends no name', async () => {
    const { service } = build();

    const created = (await service.findOrCreate(
      profile({ name: null }),
    )) as { name: string };

    expect(created.name).toBe('someone');
  });
});
