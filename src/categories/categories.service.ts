import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { uniqueSlug } from '../common/utils/slugify';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Small table, no pagination. `publishedCourses` lets the catalog filter rail
   * show counts and hide categories that would return nothing.
   */
  async list() {
    const categories = await this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: {
          select: {
            courses: { where: { status: CourseStatus.PUBLISHED } },
          },
        },
      },
    });

    return categories.map(({ _count, ...c }) => ({
      ...c,
      publishedCourses: _count.courses,
    }));
  }

  async create(dto: CreateCategoryDto) {
    const slug = await this.resolveSlug(dto.slug ?? dto.name);
    return this.prisma.category.create({
      data: { name: dto.name, slug },
    });
  }

  async update(id: string, dto: UpdateCategoryDto) {
    await this.ensureExists(id);

    const slug =
      dto.slug !== undefined ? await this.resolveSlug(dto.slug, id) : undefined;

    return this.prisma.category.update({
      where: { id },
      data: { name: dto.name, ...(slug !== undefined && { slug }) },
    });
  }

  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true, _count: { select: { courses: true } } },
    });

    if (!category) {
      throw new NotFoundException(`Category ${id} not found`);
    }

    // Course.categoryId is SetNull, so deleting would silently uncategorise
    // courses. Make that an explicit decision instead.
    if (category._count.courses > 0) {
      throw new ConflictException(
        `${category._count.courses} course(s) still use this category. Reassign them first.`,
      );
    }

    await this.prisma.category.delete({ where: { id } });
    return { id, deleted: true };
  }

  private async ensureExists(id: string) {
    const exists = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!exists) {
      throw new NotFoundException(`Category ${id} not found`);
    }
  }

  private resolveSlug(base: string, exceptId?: string) {
    return uniqueSlug(base, async (candidate) => {
      const found = await this.prisma.category.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      return found !== null && found.id !== exceptId;
    });
  }
}
