import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paginated } from '../../common/dto/paginated-result';
import { QueryUsersDto } from './dto/user.dto';

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatarUrl: true,
  createdAt: true,
  _count: { select: { enrollments: true, coursesCreated: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class AdminUsersService {
  constructor(private prisma: PrismaService) {}

  async list(query: QueryUsersDto) {
    const where: Prisma.UserWhereInput = {
      ...(query.role && { role: query.role }),
      ...(query.q && {
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { email: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: { createdAt: query.sortDir },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return paginated(items, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...userSelect,
        bio: true,
        enrollments: {
          orderBy: { enrolledAt: 'desc' },
          select: {
            id: true,
            status: true,
            progressPct: true,
            enrolledAt: true,
            completedAt: true,
            course: { select: { id: true, title: true, slug: true } },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    return user;
  }

  async setRole(id: string, role: Role, callerId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, name: true },
    });

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    if (user.role === role) {
      throw new BadRequestException(`${user.name} is already ${role}`);
    }

    // Losing the last admin locks everyone out of the admin area for good.
    if (user.role === Role.ADMIN && role !== Role.ADMIN) {
      const admins = await this.prisma.user.count({
        where: { role: Role.ADMIN },
      });

      if (admins <= 1) {
        throw new ConflictException(
          'This is the only administrator. Promote someone else first.',
        );
      }

      if (id === callerId) {
        throw new ConflictException(
          'You cannot remove your own administrator access.',
        );
      }
    }

    return this.prisma.user.update({
      where: { id },
      data: { role },
      select: userSelect,
    });
  }

  async remove(id: string, callerId: string) {
    if (id === callerId) {
      throw new ConflictException('You cannot delete your own account here.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        _count: { select: { coursesCreated: true } },
      },
    });

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    // Courses outlive their author's account; deleting the user would either
    // orphan or silently destroy them.
    if (user._count.coursesCreated > 0) {
      throw new ConflictException(
        `This user authored ${user._count.coursesCreated} course(s). Reassign or delete those first.`,
      );
    }

    if (user.role === Role.ADMIN) {
      const admins = await this.prisma.user.count({
        where: { role: Role.ADMIN },
      });
      if (admins <= 1) {
        throw new ConflictException(
          'This is the only administrator and cannot be deleted.',
        );
      }
    }

    // None of the learner tables cascade from User, so they go first.
    await this.prisma.$transaction([
      this.prisma.quizAttempt.deleteMany({ where: { userId: id } }),
      this.prisma.lessonProgress.deleteMany({ where: { userId: id } }),
      this.prisma.enrollment.deleteMany({ where: { userId: id } }),
      this.prisma.user.delete({ where: { id } }),
    ]);

    return { id, deleted: true };
  }
}
