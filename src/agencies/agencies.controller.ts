import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('agencies')
export class AgenciesController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@CurrentUser() user: { id: string }, @Body() body: {
    name: string; description?: string; phone: string; email?: string; areaId: string; bannerImageUrl: string;
  }) {
    const account = await this.prisma.user.findUnique({ where: { id: user.id }, include: { agency: true } });
    if (!account || !account.isActive) throw new ForbiddenException('Account is unavailable');
    if (account.agency) throw new ConflictException('This account already manages an agency');
    if (account.role !== 'USER') throw new ForbiddenException('Only a standard account can register an agency');
    if (!body.name?.trim() || !body.phone?.trim() || !body.areaId) throw new ConflictException('Agency name, contact phone and location are required');
    if (!body.bannerImageUrl?.trim()) throw new ConflictException('Upload an agency banner image before continuing');
    let bannerUrl: URL;
    try { bannerUrl = new URL(body.bannerImageUrl); } catch { throw new ConflictException('The agency banner URL is invalid'); }
    if (bannerUrl.protocol !== 'https:') throw new ConflictException('The agency banner must be uploaded securely');
    const area = await this.prisma.area.findUnique({ where: { id: body.areaId }, include: { county: true } });
    if (!area) throw new NotFoundException('Select a valid area from the location directory');
    const slugBase = body.name.trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65) || 'agency';
    const agency = await this.prisma.$transaction(async tx => {
      const created = await tx.agency.create({ data: {
        name: body.name.trim(), slug: slugBase + '-' + user.id.slice(-6),
        description: body.description?.trim() || null, bannerImageUrl: body.bannerImageUrl.trim(), phone: body.phone.trim(),
        email: body.email?.trim().toLowerCase() || account.email,
        areaId: area.id, county: area.county.name, area: area.name, ownerId: user.id,
      }});
      await tx.user.update({ where: { id: user.id }, data: { role: 'AGENCY_ADMIN' } });
      return created;
    });
    return { agency, message: 'Agency created. You can now invite existing model profiles to join.' };
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  async mine(@CurrentUser() user: { id: string }) {
    const agency = await this.prisma.agency.findUnique({
      where: { ownerId: user.id },
      include: { memberships: { include: { modelProfile: { select: { id: true, displayName: true, profilePhotoUrl: true, county: true, area: true } } } }, listings: { include: { media: { orderBy: { sortOrder: 'asc' } }, subscriptions: { include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { createdAt: 'desc' } } },
    });
    if (!agency) throw new NotFoundException('No agency is associated with this account');
    return { agency };
  }



  @Get(':slug')
  async publicAgency(@Param('slug') slug: string) {
    const agency = await this.prisma.agency.findUnique({
      where: { slug },
      include: {
        listings: {
          where: {
            status: 'APPROVED', isPublished: true,
            subscriptions: { some: { status: 'ACTIVE', expiresAt: { gt: new Date() } } },
          },
          include: {
            media: { orderBy: { sortOrder: 'asc' } },
            subscriptions: { where: { status: 'ACTIVE', expiresAt: { gt: new Date() } }, include: { plan: true }, take: 1 },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    return { agency };
  }

  @Post('mine/listings')
  @UseGuards(JwtAuthGuard)
  async createAgencyListing(@CurrentUser() user: { id: string }, @Body() body: {
    displayName: string; shortDescription?: string; description?: string;
    gender?: 'WOMAN' | 'MAN' | 'TRANSGENDER' | 'OTHER';
    orientation?: 'STRAIGHT' | 'GAY' | 'BISEXUAL' | 'OTHER';
    interestedIn?: 'EVERYONE' | 'WOMEN' | 'MEN' | 'TRANSGENDER';
    age: number; heightCm?: number; weightKg?: number; bodyType?: string; nationality?: string;
    phone: string; whatsapp?: string; areaId: string; serviceIds?: string[];
    workingDays?: string[]; workingHours?: string; meetingOptions: ('INCALL' | 'OUTCALL')[];
    incallRate?: number; outcallRate?: number; profilePhotoUrl: string;
    galleryImageUrls?: string[]; introVideoUrl?: string; portfolioVideoUrls?: string[];
  }) {
    const account = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!account || !account.isActive || account.role !== 'AGENCY_ADMIN') {
      throw new ForbiddenException('An active agency manager account is required to add agency listings.');
    }
    const agency = await this.prisma.agency.findUnique({ where: { ownerId: user.id } });
    if (!agency) throw new NotFoundException('No agency is associated with this account');
    if (!body.displayName?.trim() || !body.phone?.trim()) {
      throw new BadRequestException('Display name and phone number are required.');
    }
    const age = Number(body.age);
    if (!Number.isInteger(age) || age < 18 || age > 99) {
      throw new BadRequestException('The profile must be for an adult aged 18 or over.');
    }
    if (!body.areaId) throw new BadRequestException('Search for and select an area from the location directory.');
    const area = await this.prisma.area.findUnique({ where: { id: body.areaId }, include: { county: true } });
    if (!area) throw new NotFoundException('Selected area was not found. Search and select an area from the directory.');
    const meetingOptions = [...new Set(body.meetingOptions || [])];
    if (!meetingOptions.length || meetingOptions.some(option => !['INCALL', 'OUTCALL'].includes(option))) {
      throw new BadRequestException('Select at least one meeting option: incalls or outcalls.');
    }
    const gallery = body.galleryImageUrls || [];
    const videos = body.portfolioVideoUrls?.length ? body.portfolioVideoUrls : (body.introVideoUrl ? [body.introVideoUrl] : []);
    if (gallery.length > 10 || videos.length > 5) throw new BadRequestException('A listing can include up to 10 gallery images and 5 videos.');
    const mediaUrls = [body.profilePhotoUrl, ...gallery, ...videos];
    for (const rawUrl of mediaUrls) {
      let parsed: URL;
      try { parsed = new URL(rawUrl); } catch { throw new BadRequestException('One or more media URLs are invalid.'); }
      if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.blob.vercel-storage.com') ||
          !parsed.pathname.includes('/model-profiles/' + user.id + '/')) {
        throw new BadRequestException('Listing media must be uploaded securely to your agency account media folder.');
      }
    }
    if (!body.profilePhotoUrl || !body.profilePhotoUrl.includes('/image/')) {
      throw new BadRequestException('Upload a profile image before saving.');
    }
    if (videos.some(url => !url.includes('/video/')) || gallery.some(url => !url.includes('/image/'))) {
      throw new BadRequestException('Check that gallery photos and videos were uploaded in the correct media format.');
    }
    const serviceIds = [...new Set(body.serviceIds || [])];
    const selectedServices = serviceIds.length
      ? await this.prisma.service.findMany({ where: { id: { in: serviceIds }, isActive: true } })
      : [];
    if (selectedServices.length !== serviceIds.length) {
      throw new NotFoundException('One or more selected services are unavailable. Refresh the service list and try again.');
    }
    const slugBase = body.displayName.trim().toLowerCase().normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55) || 'profile';
    const listing = await this.prisma.listing.create({
      data: {
        slug: slugBase + '-' + Date.now().toString(36),
        name: body.displayName.trim(),
        shortDescription: body.shortDescription?.trim() || null,
        description: body.description?.trim() || null,
        listingType: 'AGENCY', status: 'PENDING', isPublished: false,
        gender: body.gender, orientation: body.orientation, interestedIn: body.interestedIn,
        age, heightCm: body.heightCm, weightKg: body.weightKg,
        bodyType: body.bodyType?.trim() || null, nationality: body.nationality?.trim() || null,
        phone: body.phone.trim(), whatsapp: body.whatsapp?.trim() || null,
        county: area.county.name, area: area.name,
        services: selectedServices.map(service => service.name),
        workingDays: body.workingDays || [], workingHours: body.workingHours?.trim() || null,
        meetingOptions, incallRate: body.incallRate ?? null, outcallRate: body.outcallRate ?? null,
        ownerId: user.id, agencyId: agency.id,
        media: { create: [
          { url: body.profilePhotoUrl, type: 'IMAGE', sortOrder: 0 },
          ...gallery.map((url, index) => ({ url, type: 'IMAGE' as const, sortOrder: index + 1 })),
          ...videos.map((url, index) => ({ url, type: 'VIDEO' as const, sortOrder: gallery.length + index + 1 })),
        ] },
      },
      include: { media: { orderBy: { sortOrder: 'asc' } } },
    });
    return { listing, message: 'Escort profile saved and submitted for review. It will appear on the agency page after approval and an active subscription.' };
  }

  @Post(':agencyId/invitations')
  @UseGuards(JwtAuthGuard)
  async invite(@CurrentUser() user: { id: string }, @Param('agencyId') agencyId: string, @Body() body: { modelProfileId: string }) {
    const agency = await this.prisma.agency.findUnique({ where: { id: agencyId } });
    if (!agency) throw new NotFoundException('Agency not found');
    if (agency.ownerId !== user.id) throw new ForbiddenException('Only the agency owner can invite members');
    const profile = await this.prisma.modelProfile.findUnique({ where: { id: body.modelProfileId } });
    if (!profile) throw new NotFoundException('Model profile not found');
    const existing = await this.prisma.agencyMembership.findFirst({
      where: { modelProfileId: profile.id, status: { in: ['PENDING', 'ACTIVE'] } },
    });
    if (existing) throw new ConflictException('This profile already has a pending or active agency membership');
    const membership = await this.prisma.agencyMembership.upsert({
      where: { agencyId_modelProfileId: { agencyId, modelProfileId: profile.id } },
      create: { agencyId, modelProfileId: profile.id, invitedById: user.id, status: 'PENDING' },
      update: { invitedById: user.id, status: 'PENDING', invitedAt: new Date(), respondedAt: null },
    });
    return { membership, message: 'Invitation created. The profile owner must accept before the agency relationship becomes active.' };
  }

  @Post('memberships/:membershipId/respond')
  @UseGuards(JwtAuthGuard)
  async respond(@CurrentUser() user: { id: string }, @Param('membershipId') membershipId: string, @Body() body: { accept: boolean }) {
    const membership = await this.prisma.agencyMembership.findUnique({
      where: { id: membershipId }, include: { modelProfile: true },
    });
    if (!membership) throw new NotFoundException('Invitation not found');
    if (membership.modelProfile.userId !== user.id) throw new ForbiddenException('Only the profile owner can respond to this invitation');
    if (membership.status !== 'PENDING') throw new ConflictException('This invitation is no longer pending');
    const updated = await this.prisma.agencyMembership.update({
      where: { id: membershipId },
      data: { status: body.accept ? 'ACTIVE' : 'REJECTED', respondedAt: new Date() },
    });
    return { membership: updated };
  }
}
