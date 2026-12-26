import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateRoleDto } from './dto/update-role.dto';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly auth: AuthService, private readonly prisma: PrismaService, private readonly subscriptions: SubscriptionsService) {}

  @Get('me/listings')
  @Roles(UserRole.MODEL)
  async myListings(@CurrentUser() user: { id: string }) {
    await this.subscriptions.expireDueSubscriptions();
    const listings = await this.prisma.listing.findMany({
      where: { ownerId: user.id },
      select: {
        id: true, slug: true, name: true, shortDescription: true, description: true,
        county: true, area: true, status: true, listingType: true,
        gender: true, orientation: true, interestedIn: true, age: true,
        heightCm: true, weightKg: true, nationality: true, phone: true, whatsapp: true,
        services: true, workingDays: true, workingHours: true,
        createdAt: true, updatedAt: true,
        isPublished: true, meetingOptions: true, incallRate: true, outcallRate: true,
        media: { orderBy: { sortOrder: 'asc' }, select: { id: true, url: true, type: true, sortOrder: true } },
        subscriptions: { include: { plan: true, payments: { orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { createdAt: 'desc' } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return { listings };
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  listUsers() { return this.auth.listUsers(); }

  @Patch(':id/role')
  @Roles(UserRole.SUPER_ADMIN)
  updateRole(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.auth.updateRole(id, dto.role);
  }
}
