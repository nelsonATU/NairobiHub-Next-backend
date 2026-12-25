import { Controller, Get, Param, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Body, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('listings')
export class ListingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderate(@Param('id') id: string, @Body() body: { status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'PENDING' | 'DRAFT' }) {
    const status = body.status;
    const activeSubscription = await this.prisma.advertSubscription.findFirst({
      where: { listingId: id, status: 'ACTIVE', expiresAt: { gt: new Date() } },
    });
    return this.prisma.listing.update({
      where: { id },
      data: { status, isPublished: status === 'APPROVED' && Boolean(activeSubscription) },
    });
  }

  @Get()
  async listPublished() {
    const now = new Date();
    return this.prisma.listing.findMany({
      where: {
        status: 'APPROVED',
        isPublished: true,
        subscriptions: { some: { status: 'ACTIVE', expiresAt: { gt: now } } },
      },
      include: { media: { orderBy: { sortOrder: 'asc' } }, subscriptions: { where: { status: 'ACTIVE' }, include: { plan: true }, take: 1 } },
      orderBy: [{ subscriptions: { _count: 'desc' } }, { updatedAt: 'desc' }],
    });
  }

  @Get(':slug')
  async getPublished(@Param('slug') slug: string) {
    const now = new Date();
    const listing = await this.prisma.listing.findFirst({
      where: {
        slug, status: 'APPROVED', isPublished: true,
        subscriptions: { some: { status: 'ACTIVE', expiresAt: { gt: now } } },
      },
      include: { media: { orderBy: { sortOrder: 'asc' } }, subscriptions: { where: { status: 'ACTIVE' }, include: { plan: true }, take: 1 } },
    });
    if (!listing) throw new NotFoundException('Advert not found or no longer active.');
    return listing;
  }
}
