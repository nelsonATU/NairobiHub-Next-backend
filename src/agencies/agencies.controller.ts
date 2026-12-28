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
    const slugBase = body.name.trim().toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65) || 'agency';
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
    displayName: string; phone: string; age: number; county: string; area: string;
    gender: 'WOMAN' | 'MAN' | 'TRANSGENDER'; description?: string; bodyType?: string;
    interestedIn?: 'EVERYONE' | 'WOMEN' | 'MEN' | 'TRANSGENDER'; services?: string[];
    workingDays?: string[]; workingHours?: string; profileImageUrl: string;
  }) {
    const agency = await this.prisma.agency.findUnique({ where: { ownerId: user.id } });
    if (!agency) throw new NotFoundException('No agency is associated with this account');
    if (!body.displayName?.trim() || !body.phone?.trim() || !body.county?.trim() || !body.area?.trim()) {
      throw new BadRequestException('Name, phone number and location are required.');
    }
    const age = Number(body.age);
    if (!Number.isInteger(age) || age < 18 || age > 99) throw new BadRequestException('The profile must be for an adult aged 18 or over.');
    if (!body.profileImageUrl?.startsWith('https://')) throw new BadRequestException('Upload a valid profile image before saving.');
    let imageUrl: URL;
    try { imageUrl = new URL(body.profileImageUrl); } catch { throw new BadRequestException('Invalid profile image URL.'); }
    if (!imageUrl.hostname.endsWith('.blob.vercel-storage.com') ||
        !imageUrl.pathname.includes('/model-profiles/' + user.id + '/image/')) {
      throw new BadRequestException('The profile image must be uploaded to your agency account media folder.');
    }
    const slugBase = body.displayName.trim().toLowerCase().normalize('NFKD')
      .replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55) || 'profile';
    const listing = await this.prisma.listing.create({
      data: {
        slug: slugBase + '-' + Date.now().toString(36),
        name: body.displayName.trim(), phone: body.phone.trim(),
        age, county: body.county.trim(), area: body.area.trim(),
        description: body.description?.trim() || null, bodyType: body.bodyType || null,
        gender: body.gender, interestedIn: body.interestedIn || 'EVERYONE',
        services: Array.isArray(body.services) ? body.services : [],
        workingDays: Array.isArray(body.workingDays) ? body.workingDays : [],
        workingHours: body.workingHours?.trim() || null,
        listingType: 'AGENCY', status: 'PENDING', isPublished: false,
        ownerId: user.id, agencyId: agency.id,
        media: { create: { url: body.profileImageUrl, type: 'IMAGE', sortOrder: 0 } },
      },
      include: { media: true },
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
