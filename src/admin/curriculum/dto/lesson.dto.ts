import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ContentType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class CreateLessonDto {
  @ApiProperty({ minLength: 2, maxLength: 200 })
  @IsString()
  @Length(2, 200)
  title: string;

  @ApiProperty({ enum: ContentType })
  @IsEnum(ContentType)
  contentType: ContentType;

  @ApiProperty({
    description:
      'TEXT -> markdown body. VIDEO/FILE -> URL, typically from POST /uploads/file.',
  })
  @IsString()
  @Length(1, 100_000)
  content: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 600 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  durationMin?: number;
}

export class UpdateLessonDto extends PartialType(CreateLessonDto) {}
