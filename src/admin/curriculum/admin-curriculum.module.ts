import { Module } from '@nestjs/common';
import { AdminCurriculumController } from './admin-curriculum.controller';
import { AdminModulesService } from './admin-modules.service';
import { AdminLessonsService } from './admin-lessons.service';

@Module({
  controllers: [AdminCurriculumController],
  providers: [AdminModulesService, AdminLessonsService],
  exports: [AdminModulesService, AdminLessonsService],
})
export class AdminCurriculumModule {}
