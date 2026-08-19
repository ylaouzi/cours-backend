import { ApiPropertyOptional } from '@nestjs/swagger';
import { Difficulty } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PageDto } from '../../common/dto/pagination.dto';

export const CATALOG_SORTS = ['newest', 'title', 'popular'] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export class QueryCoursesDto extends PageDto {
  @ApiPropertyOptional({ description: 'Free-text match on title/description' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: Difficulty })
  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    description: 'Category slug — what the client has in the URL',
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    enum: CATALOG_SORTS,
    default: 'newest',
    description: 'Direction is implied: newest desc, title asc, popular desc',
  })
  @IsOptional()
  @IsIn(CATALOG_SORTS)
  sort: CatalogSort = 'newest';
}
