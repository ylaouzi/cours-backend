import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';

export class ChoiceInputDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @IsString()
  @Length(1, 500)
  text: string;

  @ApiProperty({ default: false })
  @IsBoolean()
  isCorrect: boolean;
}

export class CreateQuestionDto {
  @ApiProperty({ minLength: 3, maxLength: 1000 })
  @IsString()
  @Length(3, 1000)
  text: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'true -> two or more correct choices, rendered as checkboxes. Must agree with the choices.',
  })
  @IsOptional()
  @IsBoolean()
  multiple?: boolean;

  @ApiProperty({ type: [ChoiceInputDto], minItems: 2, maxItems: 10 })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ChoiceInputDto)
  choices: ChoiceInputDto[];
}

/**
 * `choices` is optional here: omit it to rename a question without touching
 * its answer key. Supplying it REPLACES the whole set (see the service).
 */
export class UpdateQuestionDto {
  @ApiPropertyOptional({ minLength: 3, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @Length(3, 1000)
  text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  multiple?: boolean;

  @ApiPropertyOptional({ type: [ChoiceInputDto], minItems: 2, maxItems: 10 })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ChoiceInputDto)
  choices?: ChoiceInputDto[];
}
