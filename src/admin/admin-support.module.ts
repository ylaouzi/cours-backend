import { Module } from '@nestjs/common';
import { AdminUsersController } from './users/admin-users.controller';
import { AdminUsersService } from './users/admin-users.service';
import { AdminStatsController } from './stats/admin-stats.controller';
import { AdminStatsService } from './stats/admin-stats.service';

/** User management and the stats dashboard — the non-content admin surface. */
@Module({
  controllers: [AdminUsersController, AdminStatsController],
  providers: [AdminUsersService, AdminStatsService],
})
export class AdminSupportModule {}
