import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ListingStatus, MediaType, Prisma, SubscriptionStatus, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

function planTier(plan: { priority?: number; featuredPlacement?: boolean; slug?: string; name?: string } | null | undefined) {
  if (!plan) return 'REGULAR';
  if ((plan.priority ?? 0) >= 2 || /vip/i.test(plan.slug || plan.name || '')) return 'VIP';
  if ((plan.priority ?? 0) >= 1 || plan.featuredPlacement || /premium|standard/i.test(plan.slug || plan.name || '')) return 'PREMIUM';
  return 'REGULAR';
}

@Controller('listings')
export class ListingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderate(@Param('id') id: string, @Body() body: { status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'PENDING' | 'DRAFT' }) {
    const status = body.status;
    const listing = await this.prisma.listing.findUnique({ where: { id }, select: { id: true, agencyId: true } });
    if (!listing) throw new NotFoundException('Advert not found.');
    const now = new Date();
    const [activeSubscription, activeAgencySubscription] = await Promise.all([
      this.prisma.advertSubscription.findFirst({
        where: { listingId: id, status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
      }),
      listing.agencyId ? this.prisma.agencySubscription.findFirst({
        where: { agencyId: listing.agencyId, status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
      }) : Promise.resolve(null),
    ]);
    if (status === 'APPROVED' && !activeSubscription && !activeAgencySubscription && !listing.agencyId) {
      throw new BadRequestException('This advert cannot be activated until it has a valid, paid subscription.');
    }
    return this.prisma.listing.update({
      where: { id },
      data: { status, isPublished: status === 'APPROVED' && Boolean(activeSubscription || activeAgencySubscription) },
    });
  }

  @Get()
  async listPublished() {
    // Public production directory: only approved, published adverts with a
    // currently active, unexpired subscription are eligible for display.
    const now = new Date();
    const listings = await this.prisma.listing.findMany({
      where: {
        status: 'APPROVED',
        isPublished: true,
        OR: [
          { agencyId: null, subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } } } },
          { agencyId: { not: null }, agency: { is: { subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } } } } } },
        ],
      },
      include: {
        media: { orderBy: { sortOrder: 'asc' } },
        subscriptions: {
          where: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
          include: { plan: true },
          orderBy: { expiresAt: 'desc' },
          take: 1,
        },
        agency: { include: { subscriptions: { where: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } }, include: { plan: true }, orderBy: { expiresAt: 'desc' }, take: 1 } } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return listings
      .map((listing) => ({ ...listing, subscriptionTier: planTier(listing.subscriptions[0]?.plan || listing.agency?.subscriptions[0]?.plan) }))
      .sort((a, b) => {
        const order: Record<string, number> = { VIP: 0, PREMIUM: 1, REGULAR: 2 };
        return order[a.subscriptionTier] - order[b.subscriptionTier]
          || (b.subscriptions[0]?.plan?.priority || 0) - (a.subscriptions[0]?.plan?.priority || 0)
          || b.updatedAt.getTime() - a.updatedAt.getTime();
      });
  }

  // Public, paginated video feed. Independent model listings require their own
  // active advert subscription; agency listings require the agency's active subscription.
  @Get('videos')
  async listPublishedVideos(@Query('page') pageValue = '1', @Query('limit') limitValue = '12') {
    const page = Math.max(1, Number.parseInt(pageValue, 10) || 1);
    const limit = Math.min(30, Math.max(1, Number.parseInt(limitValue, 10) || 12));
    const now = new Date();
    const where: Prisma.ListingMediaWhereInput = {
      type: MediaType.VIDEO,
      listing: {
        is: {
          status: ListingStatus.APPROVED,
          isPublished: true,
          OR: [
            { agencyId: null, subscriptions: { some: { status: SubscriptionStatus.ACTIVE, startsAt: { lte: now }, expiresAt: { gt: now } } } },
            { agencyId: { not: null }, agency: { is: { subscriptions: { some: { status: SubscriptionStatus.ACTIVE, startsAt: { lte: now }, expiresAt: { gt: now } } } } } },
          ],
        },
      },
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.listingMedia.findMany({
        where,
        include: {
          listing: {
            select: {
              id: true, slug: true, name: true, county: true, area: true, listingType: true,
              agency: { select: { id: true, name: true, slug: true } },
              media: { where: { type: MediaType.IMAGE }, orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.listingMedia.count({ where }),
    ]);
    return {
      videos: items.map((media) => ({
        id: media.id, url: media.url, viewCount: media.viewCount,
        createdAt: media.createdAt,
        listingId: media.listing.id, slug: media.listing.slug, name: media.listing.name,
        county: media.listing.county, area: media.listing.area,
        listingType: media.listing.listingType,
        profileImage: media.listing.media[0]?.url ?? null,
        agency: media.listing.agency,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total },
    };
  }

  // A view is counted when a video becomes meaningfully visible in the feed.
  // The client submits once per media item per feed session.
  @Post('videos/:mediaId/view')
  async countVideoView(@Param('mediaId') mediaId: string) {
    const media = await this.prisma.listingMedia.findFirst({
      where: {
        id: mediaId,
        type: MediaType.VIDEO,
        listing: {
          is: {
            status: 'APPROVED',
            isPublished: true,
            OR: [
              { agencyId: null, subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: new Date() }, expiresAt: { gt: new Date() } } } },
              { agencyId: { not: null }, agency: { is: { subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: new Date() }, expiresAt: { gt: new Date() } } } } } },
            ],
          },
        },
      },
      select: { id: true },
    });
    if (!media) throw new NotFoundException('Video not found or no longer available.');
    const updated = await this.prisma.listingMedia.update({
      where: { id: mediaId },
      data: { viewCount: { increment: 1 } },
      select: { viewCount: true },
    });
    return { mediaId, viewCount: updated.viewCount };
  }

  // Models upload additional media after choosing and activating a plan.
  // Limits are checked against the active plan on the server, not trusted from the browser.
  @Post(':id/media')
  @UseGuards(JwtAuthGuard)
  async addMedia(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() body: { url: string; type: 'IMAGE' | 'VIDEO' },
  ) {
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (!url || !/^https:\/\//i.test(url)) throw new BadRequestException('A valid uploaded media URL is required.');
    if (body.type !== 'IMAGE' && body.type !== 'VIDEO') throw new BadRequestException('Media type must be IMAGE or VIDEO.');
    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch { throw new BadRequestException('A valid uploaded media URL is required.'); }
    const expectedFolder = body.type === 'IMAGE' ? 'image' : 'video';
    if (!parsedUrl.hostname.endsWith('.blob.vercel-storage.com') ||
        !parsedUrl.pathname.includes(`/model-profiles/${user.id}/${expectedFolder}/`)) {
      throw new BadRequestException('Media must be uploaded to your own NairobiHub media folder.');
    }

    const listing = await this.prisma.listing.findFirst({
      where: { id, ownerId: user.id },
      include: {
        subscriptions: {
          where: { status: 'ACTIVE', startsAt: { lte: new Date() }, expiresAt: { gt: new Date() } },
          include: { plan: true },
          orderBy: { expiresAt: 'desc' },
          take: 1,
        },
        agency: { include: { subscriptions: { where: { status: 'ACTIVE', startsAt: { lte: new Date() }, expiresAt: { gt: new Date() } }, include: { plan: true }, orderBy: { expiresAt: 'desc' }, take: 1 } } },
        media: { select: { type: true, sortOrder: true } },
      },
    });
    if (!listing) throw new NotFoundException('Advert not found in your account.');
    const activeSubscription = listing.subscriptions[0] || listing.agency?.subscriptions[0];
    if (!activeSubscription) throw new ForbiddenException('An active subscription is required before uploading additional advert media.');
    const plan = activeSubscription.plan;
    const imageCount = listing.media.filter((item) => item.type === MediaType.IMAGE).length;
    const galleryCount = Math.max(0, imageCount - 1); // the first image is the required profile image
    const videoCount = listing.media.filter((item) => item.type === MediaType.VIDEO).length;

    if (body.type === 'IMAGE' && galleryCount >= plan.maxGalleryImages) {
      throw new BadRequestException(`Your ${plan.name} plan allows up to ${plan.maxGalleryImages} gallery images. Upgrade your plan to upload more.`);
    }
    if (body.type === 'VIDEO' && videoCount >= plan.maxVideos) {
      throw new BadRequestException(`Your ${plan.name} plan allows up to ${plan.maxVideos} videos. Upgrade your plan to upload more.`);
    }

    const sortOrder = listing.media.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;
    const media = await this.prisma.listingMedia.create({
      data: { listingId: listing.id, url, type: body.type, sortOrder },
    });
    return {
      media,
      usage: {
        galleryImages: body.type === 'IMAGE' ? galleryCount + 1 : galleryCount,
        maxGalleryImages: plan.maxGalleryImages,
        videos: body.type === 'VIDEO' ? videoCount + 1 : videoCount,
        maxVideos: plan.maxVideos,
      },
    };
  }

  @Get(':slug')
  async getPublished(@Param('slug') slug: string) {
    const now = new Date();
    const listing = await this.prisma.listing.findFirst({
      where: {
        slug, status: 'APPROVED', isPublished: true,
        OR: [
          { agencyId: null, subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } } } },
          { agencyId: { not: null }, agency: { subscriptions: { some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } } } } },
        ],
      },
      include: {
        media: { orderBy: { sortOrder: 'asc' } },
        subscriptions: { where: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } }, include: { plan: true }, take: 1 },
        agency: { include: { subscriptions: { where: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } }, include: { plan: true }, take: 1 } } },
      },
    });
    if (!listing) throw new NotFoundException('Advert not found or no longer active.');
    return { ...listing, subscriptionTier: planTier(listing.subscriptions[0]?.plan || listing.agency?.subscriptions[0]?.plan) };
  }
}
