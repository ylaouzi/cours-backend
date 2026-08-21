import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class ExchangeCodeDto {
  @ApiProperty({ description: 'The single-use code from the callback redirect' })
  @IsString()
  // 32 random bytes as base64url is 43 chars; bound it rather than accepting
  // an arbitrarily long string into a map lookup.
  @Length(20, 128)
  code!: string;
}
