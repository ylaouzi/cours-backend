import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminStatsService } from './admin-stats.service';

@ApiTags('admin/stats')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private stats: AdminStatsService) {}

  @Get()
  @ApiOperation({
    summary: 'Platform totals, completion and pass rates, signups, top courses',
  })
  overview() {
    return this.stats.overview();
  }
}
