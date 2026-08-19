import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname, join } from 'path';

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');

const MB = 1024 * 1024;
export const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_MB ?? 5) * MB;
export const MAX_FILE_BYTES = Number(process.env.MAX_FILE_MB ?? 100) * MB;

// SVG is deliberately absent: it can carry script and we serve these files
// from the same origin as the app.
const IMAGE_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
];

const FILE_MIME = [
  ...IMAGE_MIME,
  'application/pdf',
  'application/zip',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'video/mp4',
  'video/webm',
];

function ensureUploadDir() {
  if (!existsSync(UPLOAD_DIR)) {
    mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

/**
 * Never reuse the client's filename: it is attacker-controlled and can carry
 * path traversal. Only the extension is kept, and only if it looks sane.
 */
const storage = () => {
  ensureUploadDir();
  return diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
      cb(null, `${Date.now()}-${randomUUID()}${safeExt}`);
    },
  });
};

const filterFor =
  (allowed: string[]) =>
  (
    _req: unknown,
    file: { mimetype: string },
    cb: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (!allowed.includes(file.mimetype)) {
      return cb(
        new BadRequestException(
          `Unsupported file type "${file.mimetype}". Allowed: ${allowed.join(', ')}`,
        ),
        false,
      );
    }
    cb(null, true);
  };

export const imageUploadOptions = {
  storage: storage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: filterFor(IMAGE_MIME),
};

export const fileUploadOptions = {
  storage: storage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: filterFor(FILE_MIME),
};
