import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';
import { UPLOAD_DIR } from './multer.config';

export interface UploadedFileResult {
  url: string;
  filename: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(private config: ConfigService) {}

  /**
   * Absolute URL on purpose: when storage moves to S3 the shape of what the
   * client receives does not change, so no client code has to be touched.
   */
  toPublicUrl(filename: string): string {
    const base = (
      this.config.get<string>('APP_URL') ?? 'http://localhost:3000'
    ).replace(/\/+$/, '');
    return `${base}/uploads/${filename}`;
  }

  describe(file: Express.Multer.File): UploadedFileResult {
    return {
      url: this.toPublicUrl(file.filename),
      filename: file.filename,
      mimetype: file.mimetype,
      size: file.size,
    };
  }

  /**
   * Best-effort cleanup, used when a DB write fails after the file already
   * landed on disk. Never throws — an orphaned file is not worth a 500.
   */
  async remove(fileUrlOrName: string | null | undefined): Promise<void> {
    if (!fileUrlOrName) return;

    const filename = basename(fileUrlOrName);
    try {
      await unlink(join(UPLOAD_DIR, filename));
    } catch (err) {
      this.logger.warn(`Could not delete upload "${filename}": ${err}`);
    }
  }
}
