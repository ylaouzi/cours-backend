import {
  Body,
  Controller,
  Delete,
  Get,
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
import { ReorderDto } from '../curriculum/dto/reorder.dto';
import { AdminQuizzesService } from './admin-quizzes.service';
import { CreateQuizDto, UpdateQuizDto } from './dto/quiz.dto';
import { CreateQuestionDto, UpdateQuestionDto } from './dto/question.dto';

@ApiTags('admin/quizzes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminQuizzesController {
  constructor(private quizzes: AdminQuizzesService) {}

  @Post('modules/:moduleId/quiz')
  @ApiOperation({ summary: 'Create the module quiz (one per module)' })
  createForModule(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateQuizDto,
  ) {
    return this.quizzes.createForModule(moduleId, dto);
  }

  @Post('courses/:courseId/final-quiz')
  @ApiOperation({ summary: 'Create the course final quiz (one per course)' })
  createForCourse(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateQuizDto,
  ) {
    return this.quizzes.createForCourse(courseId, dto);
  }

  @Get('quizzes/:id')
  @ApiOperation({ summary: 'Quiz with its answer key' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.findOne(id);
  }

  @Patch('quizzes/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateQuizDto) {
    return this.quizzes.update(id, dto);
  }

  @Delete('quizzes/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.remove(id);
  }

  @Post('quizzes/:id/questions')
  @ApiOperation({ summary: 'Append a question with its choices' })
  addQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateQuestionDto,
  ) {
    return this.quizzes.addQuestion(id, dto);
  }

  @Patch('quizzes/:id/questions/reorder')
  @ApiOperation({ summary: 'Rewrite question positions to 1..n' })
  reorderQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderDto,
  ) {
    return this.quizzes.reorderQuestions(id, dto.orderedIds);
  }

  @Patch('questions/:id')
  @ApiOperation({
    summary: 'Update a question. Sending "choices" replaces the whole set.',
  })
  updateQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuestionDto,
  ) {
    return this.quizzes.updateQuestion(id, dto);
  }

  @Delete('questions/:id')
  removeQuestion(@Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.removeQuestion(id);
  }
}
