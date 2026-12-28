import { Body, Controller, ForbiddenException, Get, Param, Patch, UseGuards } from '@nestjs/common';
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

    // A MODEL account is created only after the advertiser form is submitted.
    // Backfill its advert from the saved ModelProfile if an older submission
    // upgraded the account without creating the corresponding Listing.
    const existing = await this.prisma.listing.findMany({ where: { ownerId: user.id }, select: { id: true } });
    if (existing.length === 0) {
      const profile = await this.prisma.modelProfile.findUnique({ where: { userId: user.id } });
      if (profile) {
        const baseSlug = profile.displayName.toLowerCase().normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '').slice(0, 70) || 'advert';
        await this.prisma.listing.create({
          data: {
            slug: `${baseSlug}-${user.id.slice(-6)}`,
            name: profile.displayName,
            shortDescription: profile.shortDescription,
            description: profile.description,
            listingType: 'INDEPENDENT',
            status: 'PENDING',
            gender: profile.gender,
            orientation: profile.orientation,
            interestedIn: profile.interestedIn,
            age: profile.age,
            heightCm: profile.heightCm,
            weightKg: profile.weightKg,
            bodyType: profile.bodyType,
            nationality: profile.nationality,
            phone: profile.phone || '',
            whatsapp: profile.whatsapp,
            county: profile.county || '',
            area: profile.area || '',
            services: profile.services,
            workingDays: profile.workingDays,
            workingHours: profile.workingHours,
            ownerId: user.id,
            meetingOptions: profile.meetingOptions,
            incallRate: profile.incallRate,
            outcallRate: profile.outcallRate,
            isPublished: false,
            media: { create: [
              ...(profile.profilePhotoUrl ? [{ url: profile.profilePhotoUrl, type: 'IMAGE' as const, sortOrder: 0 }] : []),
              ...profile.galleryImageUrls.map((url, index) => ({ url, type: 'IMAGE' as const, sortOrder: index + 1 })),
              ...profile.portfolioVideoUrls.map((url, index) => ({ url, type: 'VIDEO' as const, sortOrder: index })),
            ] },
          },
        });
      }
    }

    const listings = await this.prisma.listing.findMany({
      where: { ownerId: user.id },
      select: {
        id: true, slug: true, name: true, shortDescription: true, description: true,
        county: true, area: true, status: true, listingType: true,
        gender: true, orientation: true, interestedIn: true, age: true,
        heightCm: true, weightKg: true, bodyType: true, nationality: true, phone: true, whatsapp: true,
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

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN)
  async updateStatus(@Param('id') id: string, @CurrentUser() actor: { id: string }, @Body() body: { isActive: boolean }) {
    if (typeof body.isActive !== 'boolean') throw new ForbiddenException('A valid account status is required.');
    if (id === actor.id && !body.isActive) throw new ForbiddenException('You cannot suspend your own administrator account.');
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new ForbiddenException('Account not found.');
    if (target.role === UserRole.SUPER_ADMIN && !body.isActive) {
      const activeAdmins = await this.prisma.user.count({ where: { role: UserRole.SUPER_ADMIN, isActive: true } });
      if (activeAdmins <= 1) throw new ForbiddenException('The last active super-admin account cannot be suspended.');
    }
    return this.prisma.user.update({ where: { id }, data: { isActive: body.isActive }, select: { id: true, displayName: true, email: true, role: true, isActive: true } });
  }

  @Patch(':id/role')
  @Roles(UserRole.SUPER_ADMIN)
  async updateRole(@Param('id') id: string, @CurrentUser() actor: { id: string }, @Body() dto: UpdateRoleDto) {
    if (id === actor.id && dto.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You cannot remove your own super-admin access.');
    }
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new ForbiddenException('Account not found.');
    if (target.role === UserRole.SUPER_ADMIN && dto.role !== UserRole.SUPER_ADMIN) {
      const activeAdmins = await this.prisma.user.count({ where: { role: UserRole.SUPER_ADMIN, isActive: true } });
      if (activeAdmins <= 1) throw new ForbiddenException('The last active super-admin account cannot be demoted.');
    }
    return this.auth.updateRole(id, dto.role);
  }
}
