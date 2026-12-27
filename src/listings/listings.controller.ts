import { Body, Controller, Get, Param, Patch, NotFoundException, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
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
    // Explore is an advert directory: show every database advert, including
    // pending, rejected, suspended, draft, unpaid, and expired adverts.
    // The card exposes its status so inactive adverts are not mistaken for live ads.
    const listings = await this.prisma.listing.findMany({
      include: {
        media: { orderBy: { sortOrder: 'asc' } },
        subscriptions: {
          include: { plan: true },
          orderBy: { updatedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return listings.sort((a, b) => {
      const ap = a.subscriptions[0]?.plan;
      const bp = b.subscriptions[0]?.plan;
      return Number(Boolean(bp?.featuredPlacement)) - Number(Boolean(ap?.featuredPlacement))
        || (bp?.priority || 0) - (ap?.priority || 0)
        || b.updatedAt.getTime() - a.updatedAt.getTime();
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
