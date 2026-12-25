import { Controller, Get, Param, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('listings')
export class ListingsController {
  constructor(private readonly prisma: PrismaService) {}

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
