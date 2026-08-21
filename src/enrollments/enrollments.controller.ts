import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { EnrollmentsService } from './enrollments.service';
import { QueryEnrollmentsDto } from './dto/query-enrollments.dto';

@ApiTags('enrollments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class EnrollmentsController {
  constructor(private enrollments: EnrollmentsService) {}

  @Post('courses/:id/enroll')
  @ApiOperation({ summary: 'Join a PUBLISHED course' })
  enroll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) courseId: string,
  ) {
    return this.enrollments.enroll(user.id, courseId);
  }

  @Delete('courses/:id/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Leave a course. Lesson progress and quiz attempts are kept.',
  })
  unenroll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) courseId: string,
  ) {
    return this.enrollments.unenroll(user.id, courseId);
  }

  @Get('me/enrollments')
  @ApiOperation({ summary: 'My courses with progress and resume target' })
  listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryEnrollmentsDto,
  ) {
    return this.enrollments.listMine(user.id, query);
  }

  @Get('me/enrollments/:courseId/certificate')
  @ApiOperation({
    summary: 'Certificate for a completed course. 404 until it is finished.',
  })
  certificate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ) {
    return this.enrollments.certificate(user.id, courseId);
  }

  @Get('me/enrollments/:courseId')
  @ApiOperation({
    summary:
      'Player payload: curriculum with per-item progress, locks and quiz results. No lesson bodies.',
  })
  player(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ) {
    return this.enrollments.playerPayload(user.id, courseId);
  }
}
