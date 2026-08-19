import { ApiPropertyOptional } from '@nestjs/swagger';
import { CourseStatus, Difficulty } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export const ADMIN_COURSE_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'title',
] as const;

export type AdminCourseSortField = (typeof ADMIN_COURSE_SORT_FIELDS)[number];

export class QueryAdminCoursesDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Free-text match on title/description' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: CourseStatus })
  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;

  @ApiPropertyOptional({ enum: Difficulty })
  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Only courses authored by the caller' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({ enum: ADMIN_COURSE_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(ADMIN_COURSE_SORT_FIELDS)
  sortBy: AdminCourseSortField = 'createdAt';
}
