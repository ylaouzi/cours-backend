import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { EnrollmentsService } from './enrollments.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProgressService } from '../progress/progress.service';

/**
 * Admins must not be able to enrol.
 *
 * This is an authorisation boundary rather than a cosmetic one: every metric
 * on the admin dashboard counts enrolment rows without filtering by role, so
 * an admin enrolment silently moves the numbers the admin console reports.
 * Hiding the button is not enough — this covers the API rule itself.
 */
describe('EnrollmentsService.enroll — role rule', () => {
  const buildService = (role: Role) => {
    const course = {
      findUnique: jest.fn().mockResolvedValue({
        id: 'course-1',
        status: 'PUBLISHED',
        title: 'A course',
      }),
    };
    const enrollment = {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'enrolment-1' }),
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ role }) },
      course,
      enrollment,
    } as unknown as PrismaService;

    const progress = {
      recomputeEnrollment: jest.fn().mockResolvedValue(undefined),
    } as unknown as ProgressService;

    const service = new EnrollmentsService(prisma, progress);
    return { service, enrollment };
  };

  it('refuses an ADMIN and never writes a row', async () => {
    const { service, enrollment } = buildService(Role.ADMIN);

    await expect(service.enroll('admin-1', 'course-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(enrollment.create).not.toHaveBeenCalled();
  });

  it('lets a STUDENT through to the normal flow', async () => {
    const { service, enrollment } = buildService(Role.STUDENT);

    // findOneRaw runs past the point under test and needs more of the client
    // than this mock provides; reaching enrollment.create is the assertion.
    await service.enroll('student-1', 'course-1').catch(() => undefined);
    expect(enrollment.create).toHaveBeenCalled();
  });
});
