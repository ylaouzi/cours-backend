import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertSameMembers,
  repositionSequentially,
} from '../../common/utils/positions';
import { sanitizeLessonHtml } from '../../common/utils/sanitize-lesson-html';
import { ProgressService } from '../../progress/progress.service';
import { CreateLessonDto, UpdateLessonDto } from './dto/lesson.dto';

const lessonSelect = {
  id: true,
  title: true,
  position: true,
  contentType: true,
  content: true,
  durationMin: true,
  moduleId: true,
} as const;

@Injectable()
export class AdminLessonsService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
  ) {}

  async create(moduleId: string, dto: CreateLessonDto) {
    await this.ensureModule(moduleId);
    this.assertContentMatchesType(dto.contentType, dto.content);

    const last = await this.prisma.lesson.findFirst({
      where: { moduleId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const created = await this.prisma.lesson.create({
      data: {
        moduleId,
        title: dto.title,
        contentType: dto.contentType,
        content: this.prepareContent(dto.contentType, dto.content),
        durationMin: dto.durationMin,
        position: (last?.position ?? 0) + 1,
      },
      select: lessonSelect,
    });

    // A new lesson raises the denominator: everyone enrolled just got further
    // from 100%, and their stored percentage has to follow.
    await this.progress.recomputeCourseOfModule(moduleId);

    return created;
  }

  async update(id: string, dto: UpdateLessonDto) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
      select: { id: true, contentType: true, content: true },
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson ${id} not found`);
    }

    // Either half of the pair may be omitted, so validate the result of the
    // merge rather than the payload on its own.
    const contentType = dto.contentType ?? lesson.contentType;
    const content = dto.content ?? lesson.content;
    this.assertContentMatchesType(contentType, content);

    return this.prisma.lesson.update({
      where: { id },
      data: {
        title: dto.title,
        contentType: dto.contentType,
        content:
          dto.content === undefined
            ? undefined
            : this.prepareContent(contentType, dto.content),
        durationMin: dto.durationMin,
      },
      select: lessonSelect,
    });
  }

  async remove(id: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
      select: {
        id: true,
        moduleId: true,
        module: {
          select: {
            course: { select: { _count: { select: { enrollments: true } } } },
          },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson ${id} not found`);
    }

    await this.prisma.$transaction(async (tx) => {
      // LessonProgress cascades from Lesson.
      await tx.lesson.delete({ where: { id } });

      const remaining = await tx.lesson.findMany({
        where: { moduleId: lesson.moduleId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });

      await repositionSequentially(
        remaining.map((l) => l.id),
        (lessonId, position) =>
          tx.lesson.update({ where: { id: lessonId }, data: { position } }),
      );

      await this.progress.recomputeCourseOfModule(lesson.moduleId, tx);
    });

    return {
      id,
      deleted: true,
      affectedEnrollments: lesson.module.course._count.enrollments,
    };
  }

  async reorder(moduleId: string, orderedIds: string[]) {
    await this.ensureModule(moduleId);

    const existing = await this.prisma.lesson.findMany({
      where: { moduleId },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    assertSameMembers(
      orderedIds,
      existing.map((l) => l.id),
      'lesson in this module',
    );

    await this.prisma.$transaction(async (tx) => {
      await repositionSequentially(orderedIds, (id, position) =>
        tx.lesson.update({ where: { id }, data: { position } }),
      );
    });

    return this.prisma.lesson.findMany({
      where: { moduleId },
      orderBy: { position: 'asc' },
      select: lessonSelect,
    });
  }

  /**
   * TEXT bodies are rich text from the editor and are sanitised here, at the
   * only door into the database. VIDEO/FILE contents are URLs and are already
   * shape-checked by assertContentMatchesType.
   */
  private prepareContent(contentType: ContentType, content: string): string {
    return contentType === ContentType.TEXT
      ? sanitizeLessonHtml(content)
      : content;
  }

  /**
   * VIDEO and FILE lessons store a URL in `content`; TEXT stores the body.
   * Catching the mismatch here means the player never has to guess.
   */
  private assertContentMatchesType(contentType: ContentType, content: string) {
    if (contentType === ContentType.TEXT) return;

    const looksLikeUrl = /^(https?:)?\/\/\S+$/i.test(content.trim());
    if (!looksLikeUrl) {
      throw new BadRequestException(
        `A ${contentType} lesson must store a URL in "content" (upload it via POST /uploads/file first)`,
      );
    }
  }

  private async ensureModule(moduleId: string) {
    const mod = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { id: true },
    });

    if (!mod) {
      throw new NotFoundException(`Module ${moduleId} not found`);
    }
  }
}
