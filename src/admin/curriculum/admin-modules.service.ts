import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertSameMembers,
  repositionSequentially,
} from '../../common/utils/positions';
import { ProgressService } from '../../progress/progress.service';
import { CreateModuleDto, UpdateModuleDto } from './dto/module.dto';

const moduleSelect = {
  id: true,
  title: true,
  position: true,
  courseId: true,
  lessons: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      title: true,
      position: true,
      contentType: true,
      durationMin: true,
    },
  },
  quiz: { select: { id: true, type: true, passScore: true } },
} as const;

@Injectable()
export class AdminModulesService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
  ) {}

  async create(courseId: string, dto: CreateModuleDto) {
    await this.ensureCourse(courseId);

    const last = await this.prisma.module.findFirst({
      where: { courseId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const created = await this.prisma.module.create({
      data: {
        courseId,
        title: dto.title,
        position: (last?.position ?? 0) + 1,
      },
      select: moduleSelect,
    });

    // An empty module adds no units yet, but its quiz/lessons will — and
    // recomputing unconditionally keeps one rule instead of several.
    await this.progress.recomputeCourse(courseId);

    return created;
  }

  async update(id: string, dto: UpdateModuleDto) {
    await this.ensureModule(id);

    return this.prisma.module.update({
      where: { id },
      data: { title: dto.title },
      select: moduleSelect,
    });
  }

  async remove(id: string) {
    const mod = await this.prisma.module.findUnique({
      where: { id },
      select: {
        id: true,
        courseId: true,
        course: { select: { _count: { select: { enrollments: true } } } },
      },
    });

    if (!mod) {
      throw new NotFoundException(`Module ${id} not found`);
    }

    await this.prisma.$transaction(async (tx) => {
      // Lessons, the module quiz, and their progress/attempt rows cascade.
      await tx.module.delete({ where: { id } });

      const remaining = await tx.module.findMany({
        where: { courseId: mod.courseId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });

      await repositionSequentially(
        remaining.map((m) => m.id),
        (moduleId, position) =>
          tx.module.update({ where: { id: moduleId }, data: { position } }),
      );

      // Same transaction as the delete: the denominator changed, so every
      // enrolled learner's stored percentage is wrong until this runs.
      await this.progress.recomputeCourse(mod.courseId, tx);
    });

    return {
      id,
      deleted: true,
      affectedEnrollments: mod.course._count.enrollments,
    };
  }

  async reorder(courseId: string, orderedIds: string[]) {
    await this.ensureCourse(courseId);

    const existing = await this.prisma.module.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    assertSameMembers(
      orderedIds,
      existing.map((m) => m.id),
      'module in this course',
    );

    await this.prisma.$transaction(async (tx) => {
      await repositionSequentially(orderedIds, (id, position) =>
        tx.module.update({ where: { id }, data: { position } }),
      );
    });

    return this.prisma.module.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
      select: moduleSelect,
    });
  }

  private async ensureCourse(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found`);
    }
  }

  private async ensureModule(id: string) {
    const mod = await this.prisma.module.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!mod) {
      throw new NotFoundException(`Module ${id} not found`);
    }
  }
}
