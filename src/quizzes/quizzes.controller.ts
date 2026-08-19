import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { QuizzesService } from './quizzes.service';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

@ApiTags('quizzes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('quizzes')
export class QuizzesController {
  constructor(private quizzes: QuizzesService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Quiz for a learner — choices carry no answer key',
  })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quizzes.findForStudent(user.id, id);
  }

  @Post(':id/attempts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Submit answers; returns the score and a per-question correction',
  })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitAttemptDto,
  ) {
    return this.quizzes.submit(user.id, id, dto);
  }

  @Get(':id/attempts')
  @ApiOperation({ summary: 'My attempt history for this quiz' })
  myAttempts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quizzes.myAttempts(user.id, id);
  }
}
