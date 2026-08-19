import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { fileUploadOptions, imageUploadOptions } from './multer.config';
import { UploadsService } from './uploads.service';

const multipartBody = {
  schema: {
    type: 'object',
    properties: { file: { type: 'string', format: 'binary' } },
    required: ['file'],
  },
};

/**
 * Generic uploader. Kept separate from the resources so the client can upload
 * a course cover *before* the course exists (the create-course form needs the
 * URL up front), then send the returned URL in the create/update payload.
 */
@ApiTags('uploads')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('uploads')
export class UploadsController {
  constructor(private uploads: UploadsService) {}

  @Post('image')
  @ApiConsumes('multipart/form-data')
  @ApiBody(multipartBody)
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  uploadImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file)
      throw new BadRequestException('No file received under field "file"');
    return this.uploads.describe(file);
  }

  @Post('file')
  @ApiConsumes('multipart/form-data')
  @ApiBody(multipartBody)
  @UseInterceptors(FileInterceptor('file', fileUploadOptions))
  uploadFile(@UploadedFile() file?: Express.Multer.File) {
    if (!file)
      throw new BadRequestException('No file received under field "file"');
    return this.uploads.describe(file);
  }
}
