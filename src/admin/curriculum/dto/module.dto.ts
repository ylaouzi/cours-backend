import { ApiProperty } from '@nestjs/swagger';
import { PartialType } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class CreateModuleDto {
  @ApiProperty({ minLength: 2, maxLength: 200 })
  @IsString()
  @Length(2, 200)
  title: string;

  // `position` is intentionally absent: modules append to the end and are
  // ordered through PATCH .../modules/reorder.
}

export class UpdateModuleDto extends PartialType(CreateModuleDto) {}
