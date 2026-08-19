import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { CoursesService } from './courses.service';
import { QueryCoursesDto } from './dto/query-courses.dto';

@ApiTags('catalog')
@UseGuards(OptionalJwtAuthGuard)
@Controller('courses')
export class CoursesController {
  constructor(private courses: CoursesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Public catalog (PUBLISHED only). Sending a token adds an "enrolled" flag per card.',
  })
  list(
    @Query() query: QueryCoursesDto,
    @CurrentUser() viewer?: AuthenticatedUser,
  ) {
    return this.courses.list(query, viewer?.id);
  }

  @Get(':idOrSlug')
  @ApiOperation({
    summary:
      'Course detail with curriculum outline. No lesson bodies, no quiz answers.',
  })
  findOne(
    @Param('idOrSlug') idOrSlug: string,
    @CurrentUser() viewer?: AuthenticatedUser,
  ) {
    return this.courses.findOne(idOrSlug, viewer?.id);
  }
}
