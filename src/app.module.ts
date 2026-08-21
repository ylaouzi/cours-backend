import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { PrismaModule } from './prisma/prisma.module';
import { ProgressModule } from './progress/progress.module';
import { AuthModule } from './auth/auth.module';
import { UploadsModule } from './uploads/uploads.module';
import { HealthModule } from './health/health.module';
import { CategoriesModule } from './categories/categories.module';
import { CoursesModule } from './courses/courses.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { LessonsModule } from './lessons/lessons.module';
import { QuizzesModule } from './quizzes/quizzes.module';
import { AdminCoursesModule } from './admin/courses/admin-courses.module';
import { AdminCurriculumModule } from './admin/curriculum/admin-curriculum.module';
import { AdminQuizzesModule } from './admin/quizzes/admin-quizzes.module';
import { AdminSupportModule } from './admin/admin-support.module';
import { UPLOAD_DIR } from './uploads/multer.config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Uploaded files are reachable at /uploads/<filename>, outside the /api prefix.
    ServeStaticModule.forRoot({
      rootPath: UPLOAD_DIR,
      serveRoot: '/uploads',
      serveStaticOptions: { index: false, fallthrough: false },
    }),
    PrismaModule,
    ProgressModule,
    AuthModule,
    UploadsModule,
    HealthModule,
    CategoriesModule,
    CoursesModule,
    EnrollmentsModule,
    LessonsModule,
    QuizzesModule,
    AdminCoursesModule,
    AdminCurriculumModule,
    AdminQuizzesModule,
    AdminSupportModule,
  ],
})
export class AppModule {}
