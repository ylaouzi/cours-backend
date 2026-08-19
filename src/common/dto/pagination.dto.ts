import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export type SortDir = 'asc' | 'desc';

/** Page window only. Use this where the sort order is fixed by the endpoint. */
export class PageDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100) // hard ceiling: keeps a client from asking for the whole table
  limit: number = 12;

  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

/** Page window plus a caller-chosen direction. */
export class PaginationDto extends PageDto {
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir: SortDir = 'desc';
}
