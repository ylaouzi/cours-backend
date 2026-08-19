import { Global, Module } from '@nestjs/common';
import { ProgressService } from './progress.service';

/**
 * Global: the curriculum, quiz, enrollment and lesson modules all have to
 * recompute progress, and threading an import through each of them adds
 * nothing over exposing one stateless service.
 */
@Global()
@Module({
  providers: [ProgressService],
  exports: [ProgressService],
})
export class ProgressModule {}
