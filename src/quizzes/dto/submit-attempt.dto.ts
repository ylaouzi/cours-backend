import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsUUID, ValidateNested } from 'class-validator';

export class SubmittedAnswerDto {
  @ApiProperty()
  @IsUUID()
  questionId: string;

  @ApiProperty({
    type: [String],
    description:
      'Selected choice ids. Empty means the question was skipped, which scores zero.',
  })
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  choiceIds: string[];
}

export class SubmitAttemptDto {
  @ApiProperty({ type: [SubmittedAnswerDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SubmittedAnswerDto)
  answers: SubmittedAnswerDto[];
}
