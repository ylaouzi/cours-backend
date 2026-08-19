import { PartialType } from '@nestjs/swagger';
import { CreateCourseDto } from './create-course.dto';

/**
 * Status is deliberately absent — it moves through PATCH /:id/status so the
 * publish guard can never be bypassed by a plain field update.
 */
export class UpdateCourseDto extends PartialType(CreateCourseDto) {}
