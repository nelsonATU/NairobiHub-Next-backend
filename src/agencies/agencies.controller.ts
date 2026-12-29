import { Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('agencies')
export class AgenciesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async listPublic() {
    const now = new Date();
    const agencies = await this.prisma.agency.findMany({
      // An agency is part of the public directory only while its own
      // agency subscription is paid, active, and not expired.
      where: {
        subscriptions: {
          some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
        },
      },
      select: {
        id: true, name: true, slug: true, description: true, bannerImageUrl: true,
        services: true, workingDays: true, faqs: true,
        phone: true, email: true, county: true, area: true, createdAt: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: {
            id: true, role: true,
            modelProfile: {
              select: { id: true, displayName: true, profilePhotoUrl: true, county: true, area: true, shortDescription: true },
            },
          },
          orderBy: { invitedAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return { agencies };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@CurrentUser() user: { id: string }, @Body() body: {
    name: string; description?: string; phone: string; email?: string; areaId: string; bannerImageUrl: string;
    services?: string[]; workingDays?: string[]; faqs?: { question: string; answer: string }[];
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
        services: Array.isArray(body.services) ? [...new Set(body.services.map(value => String(value).trim()).filter(Boolean))].slice(0, 40) : [],
        workingDays: Array.isArray(body.workingDays) ? [...new Set(body.workingDays.filter(value => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].includes(value)))].slice(0, 7) : [],
        faqs: Array.isArray(body.faqs) ? body.faqs.filter(item => item && typeof item.question === 'string' && typeof item.answer === 'string').map(item => ({ question: item.question.trim().slice(0, 160), answer: item.answer.trim().slice(0, 600) })).filter(item => item.question && item.answer).slice(0, 10) : [],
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
      include: { memberships: { include: { modelProfile: { select: { id: true, displayName: true, profilePhotoUrl: true, county: true, area: true } } } } },
    });
    if (!agency) throw new NotFoundException('No agency is associated with this account');
    return { agency };
  }

  @Get(':slug')
  async getPublic(@Param('slug') slug: string) {
    const now = new Date();
    const agency = await this.prisma.agency.findFirst({
      where: {
        slug,
        subscriptions: {
          some: { status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
        },
      },
      select: {
        id: true, name: true, slug: true, description: true, bannerImageUrl: true,
        services: true, workingDays: true, faqs: true,
        phone: true, email: true, county: true, area: true, createdAt: true,
        listings: {
          where: {
            status: 'APPROVED',
            isPublished: true,
          },
          include: {
            media: { orderBy: { sortOrder: 'asc' } },
            comments: {
              where: { status: 'APPROVED', parentId: null },
              include: { replies: { where: { status: 'APPROVED' }, orderBy: { createdAt: 'asc' } } },
              orderBy: { createdAt: 'desc' },
            },
            reviews: {
              where: { status: 'APPROVED' },
              select: { id: true, authorName: true, title: true, content: true, createdAt: true },
              orderBy: { createdAt: 'desc' },
            },
          },
          orderBy: { updatedAt: 'desc' },
        },
      },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    return { agency };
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
