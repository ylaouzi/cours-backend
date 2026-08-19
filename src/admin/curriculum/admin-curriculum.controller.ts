import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminModulesService } from './admin-modules.service';
import { AdminLessonsService } from './admin-lessons.service';
import { CreateModuleDto, UpdateModuleDto } from './dto/module.dto';
import { CreateLessonDto, UpdateLessonDto } from './dto/lesson.dto';
import { ReorderDto } from './dto/reorder.dto';

@ApiTags('admin/curriculum')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminCurriculumController {
  constructor(
    private modules: AdminModulesService,
    private lessons: AdminLessonsService,
  ) {}

  // ---------- modules ----------

  @Post('courses/:courseId/modules')
  @ApiOperation({ summary: 'Append a module to the course' })
  createModule(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateModuleDto,
  ) {
    return this.modules.create(courseId, dto);
  }

  @Patch('courses/:courseId/modules/reorder')
  @ApiOperation({ summary: 'Rewrite module positions to 1..n' })
  reorderModules(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: ReorderDto,
  ) {
    return this.modules.reorder(courseId, dto.orderedIds);
  }

  @Patch('modules/:id')
  updateModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateModuleDto,
  ) {
    return this.modules.update(id, dto);
  }

  @Delete('modules/:id')
  @ApiOperation({ summary: 'Delete a module and compact the remaining ones' })
  removeModule(@Param('id', ParseUUIDPipe) id: string) {
    return this.modules.remove(id);
  }

  // ---------- lessons ----------

  @Post('modules/:moduleId/lessons')
  @ApiOperation({ summary: 'Append a lesson to the module' })
  createLesson(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateLessonDto,
  ) {
    return this.lessons.create(moduleId, dto);
  }

  @Patch('modules/:moduleId/lessons/reorder')
  @ApiOperation({ summary: 'Rewrite lesson positions to 1..n' })
  reorderLessons(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ReorderDto,
  ) {
    return this.lessons.reorder(moduleId, dto.orderedIds);
  }

  @Patch('lessons/:id')
  updateLesson(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLessonDto,
  ) {
    return this.lessons.update(id, dto);
  }

  @Delete('lessons/:id')
  @ApiOperation({ summary: 'Delete a lesson and compact the remaining ones' })
  removeLesson(@Param('id', ParseUUIDPipe) id: string) {
    return this.lessons.remove(id);
  }
}
