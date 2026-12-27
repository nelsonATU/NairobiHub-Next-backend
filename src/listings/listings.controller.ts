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

    // A model profile can exist before its owner creates or pays for an advert.
    // Include those profiles in Explore and mark them inactive until an advert
    // with an eligible subscription exists. Avoid duplicate cards when a user
    // already has a Listing record.
    const modelProfiles = await this.prisma.modelProfile.findMany({
      where: { user: { listings: { none: {} } } },
      include: {
        user: { select: { id: true, displayName: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const modelProfileCards = modelProfiles.map((profile) => ({
      id: `model-${profile.id}`,
      slug: `model-${profile.id}`,
      name: profile.displayName || profile.user.displayName || 'Model',
      shortDescription: profile.shortDescription,
      description: profile.description,
      listingType: 'INDEPENDENT',
      status: 'PENDING',
      isPublished: false,
      gender: profile.gender,
      orientation: profile.orientation,
      interestedIn: profile.interestedIn,
      age: profile.age,
      nationality: profile.nationality,
      phone: profile.phone,
      whatsapp: profile.whatsapp,
      county: profile.county,
      area: profile.area,
      media: [
        ...(profile.profilePhotoUrl ? [{ id: `model-photo-${profile.id}`, url: profile.profilePhotoUrl, type: 'IMAGE', sortOrder: 0 }] : []),
        ...profile.galleryImageUrls.map((url, index) => ({ id: `model-gallery-${profile.id}-${index}`, url, type: 'IMAGE', sortOrder: index + 1 })),
        ...profile.portfolioVideoUrls.map((url, index) => ({ id: `model-video-${profile.id}-${index}`, url, type: 'VIDEO', sortOrder: index })),
      ],
      subscriptions: [],
      subscriptionTier: 'REGULAR',
      advertStatus: 'INACTIVE',
      isModelProfileOnly: true,
      updatedAt: profile.updatedAt,
    }));

    return [...listings, ...modelProfileCards].sort((a, b) => {
      const ap = a.subscriptions[0]?.plan;
      const bp = b.subscriptions[0]?.plan;
      return Number(Boolean(bp?.featuredPlacement)) - Number(Boolean(ap?.featuredPlacement))
        || (bp?.priority || 0) - (ap?.priority || 0)
        || b.updatedAt.getTime() - a.updatedAt.getTime();
    });
  }

  @Get(':slug')
  async getPublished(@Param('slug') slug: string) {
    // Explore intentionally displays inactive adverts too, so the detail route
    // must resolve them instead of returning 404 for anything not currently paid.
    const listing = await this.prisma.listing.findFirst({
      where: { OR: [{ slug }, { id: slug }] },
      include: {
        media: { orderBy: { sortOrder: 'asc' } },
        subscriptions: {
          include: { plan: true },
          orderBy: { updatedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (listing) return listing;

    // Model profiles without a Listing use the same model-<id> slug as Explore.
    if (slug.startsWith('model-')) {
      const profileId = slug.slice('model-'.length);
      const profile = await this.prisma.modelProfile.findUnique({
        where: { id: profileId },
        include: { user: { select: { id: true, displayName: true } } },
      });
      if (profile) {
        return {
          id: `model-${profile.id}`,
          slug: `model-${profile.id}`,
          name: profile.displayName || profile.user.displayName || 'Model',
          shortDescription: profile.shortDescription,
          description: profile.description,
          listingType: 'INDEPENDENT',
          status: 'PENDING',
          isPublished: false,
          gender: profile.gender,
          orientation: profile.orientation,
          interestedIn: profile.interestedIn,
          age: profile.age,
          nationality: profile.nationality,
          phone: profile.phone,
          whatsapp: profile.whatsapp,
          county: profile.county,
          area: profile.area,
          media: [
            ...(profile.profilePhotoUrl ? [{ id: `model-photo-${profile.id}`, url: profile.profilePhotoUrl, type: 'IMAGE', sortOrder: 0 }] : []),
            ...profile.galleryImageUrls.map((url, index) => ({ id: `model-gallery-${profile.id}-${index}`, url, type: 'IMAGE', sortOrder: index + 1 })),
            ...profile.portfolioVideoUrls.map((url, index) => ({ id: `model-video-${profile.id}-${index}`, url, type: 'VIDEO', sortOrder: index })),
          ],
          subscriptions: [],
          subscriptionTier: 'REGULAR',
          advertStatus: 'INACTIVE',
          isModelProfileOnly: true,
          updatedAt: profile.updatedAt,
        };
      }
    }

    throw new NotFoundException('Advert not found.');
  }
}
