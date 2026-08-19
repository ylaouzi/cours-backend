import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { AdminCoursesService } from './admin-courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { UpdateCourseStatusDto } from './dto/update-course-status.dto';
import { QueryAdminCoursesDto } from './dto/query-admin-courses.dto';

@ApiTags('admin/courses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/courses')
export class AdminCoursesController {
  constructor(private courses: AdminCoursesService) {}

  @Get()
  @ApiOperation({ summary: 'List courses in every status' })
  list(
    @Query() query: QueryAdminCoursesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.courses.list(query, user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a DRAFT course authored by the caller' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCourseDto) {
    return this.courses.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Full curriculum tree, including quiz answer keys',
  })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.courses.findOne(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCourseDto) {
    return this.courses.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a course that has no enrollments' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.courses.remove(id);
  }

  @Get(':id/publish-readiness')
  @ApiOperation({
    summary: 'Dry run of the publish guard, for a live editor checklist',
  })
  publishReadiness(@Param('id', ParseUUIDPipe) id: string) {
    return this.courses.publishReadiness(id);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Publish / archive / unpublish. Publishing runs the guard.',
  })
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseStatusDto,
  ) {
    return this.courses.setStatus(id, dto.status);
  }

  @Get(':id/students')
  @ApiOperation({
    summary: 'Enrolled learners with progress and last activity',
  })
  students(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.courses.students(id, pagination);
  }
}
