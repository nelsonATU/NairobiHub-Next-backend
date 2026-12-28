import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Gender, Orientation } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

type CreateAgencyListingBody = {
  name?: string;
  phone?: string;
  age?: number;
  gender?: Gender;
  orientation?: Orientation;
  areaId?: string;
  profileImageUrl?: string;
  description?: string;
  bodyType?: string;
  services?: string[];
  workingDays?: string[];
};

@Controller('agencies/mine/listings')
@UseGuards(JwtAuthGuard)
export class AgencyListingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async listMine(@CurrentUser() user: { id: string }) {
    const agency = await this.prisma.agency.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });
    if (!agency) throw new NotFoundException('No agency is associated with this account');

    const listings = await this.prisma.listing.findMany({
      where: { agencyId: agency.id },
      include: {
        media: { orderBy: { sortOrder: 'asc' } },
        subscriptions: {
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return { listings };
  }

  @Post()
  async create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateAgencyListingBody,
  ) {
    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, role: true, isActive: true, agency: { select: { id: true, areaId: true, county: true, area: true } } },
    });
    if (!account || !account.isActive) {
      throw new ForbiddenException('Your account is unavailable.');
    }
    if (account.role !== 'AGENCY_ADMIN' || !account.agency) {
      throw new ForbiddenException('Only an agency administrator can add agency profiles.');
    }

    const name = body.name?.trim();
    const phone = body.phone?.trim();
    const imageUrl = body.profileImageUrl?.trim();
    if (!name || name.length < 2 || name.length > 80) {
      throw new BadRequestException('Enter a display name between 2 and 80 characters.');
    }
    if (!phone || phone.length < 7 || phone.length > 24) {
      throw new BadRequestException('Enter a valid contact phone number.');
    }
    if (!imageUrl) throw new BadRequestException('A profile image is required.');
    let parsedImageUrl: URL;
    try {
      parsedImageUrl = new URL(imageUrl);
    } catch {
      throw new BadRequestException('The profile image URL is invalid.');
    }
    if (parsedImageUrl.protocol !== 'https:') {
      throw new BadRequestException('The profile image must use HTTPS.');
    }

    const age = Number(body.age ?? 18);
    if (!Number.isInteger(age) || age < 18 || age > 99) {
      throw new BadRequestException('Agency profiles must be for adults aged 18 to 99.');
    }
    if (body.gender && !Object.values(Gender).includes(body.gender)) {
      throw new BadRequestException('Select a valid gender.');
    }
    if (body.orientation && !Object.values(Orientation).includes(body.orientation)) {
      throw new BadRequestException('Select a valid orientation.');
    }

    const areaId = body.areaId?.trim() || account.agency.areaId;
    if (!areaId) throw new BadRequestException('Select a valid area for this profile.');
    const area = await this.prisma.area.findUnique({
      where: { id: areaId },
      include: { county: true },
    });
    if (!area) throw new NotFoundException('The selected area could not be found.');

    const baseSlug = name.toLowerCase().normalize('NFKD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 65) || 'profile';
    const slug = `${baseSlug}-${Date.now().toString(36)}`;
    const services = Array.isArray(body.services)
      ? body.services.map(value => String(value).trim()).filter(Boolean).slice(0, 40)
      : [];
    const workingDays = Array.isArray(body.workingDays)
      ? body.workingDays.map(value => String(value).trim()).filter(Boolean).slice(0, 7)
      : [];
    const description = body.description?.trim() || null;

    const listing = await this.prisma.listing.create({
      data: {
        slug,
        name,
        shortDescription: description?.slice(0, 180) || null,
        description,
        listingType: 'AGENCY',
        status: 'PENDING',
        gender: body.gender,
        orientation: body.orientation,
        age,
        bodyType: body.bodyType?.trim() || null,
        phone,
        whatsapp: phone,
        county: area.county.name,
        area: area.name,
        services,
        workingDays,
        ownerId: user.id,
        agencyId: account.agency.id,
        isPublished: false,
        media: {
          create: [{ url: imageUrl, type: 'IMAGE', sortOrder: 0 }],
        },
      },
      include: { media: { orderBy: { sortOrder: 'asc' } } },
    });

    return {
      listing,
      message: 'Agency profile submitted for review. It will be published after approval and subscription activation.',
    };
  }
}
