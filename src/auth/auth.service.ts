import { ConflictException, Injectable, UnauthorizedException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, compare } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { BecomeModelDto } from './dto/become-model.dto';

const publicUser = (user: any) => ({
  id: user.id,
  name: user.displayName,
  email: user.email,
  phone: user.phone,
  role: user.role,
  isActive: user.isActive,
});

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const passwordHash = await hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: { email, displayName: dto.name.trim(), phone: dto.phone?.trim() || null, passwordHash, role: 'USER' },
    });
    return this.issueSession(user);
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    return this.issueSession(user);
  }

  async getProfile(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    return publicUser(user);
  }

  async becomeModel(id: string, dto: BecomeModelDto) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { modelProfile: true } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    if (user.role !== 'USER') throw new ForbiddenException('Only a standard member account can submit a model profile');
    if (user.modelProfile) throw new ConflictException('A model profile already exists for this account');
    if (dto.listingType === 'INDEPENDENT' && (!dto.age || dto.age < 18)) {
      throw new ConflictException('Independent model profiles must confirm an age of at least 18');
    }
    if (dto.listingType === 'AGENCY' && !dto.agencyName?.trim()) {
      throw new ConflictException('Agency name is required for an agency account');
    }

    const selectedArea = await this.prisma.area.findUnique({
      where: { id: dto.areaId },
      include: { county: true },
    });
    if (!selectedArea) throw new NotFoundException('Selected area was not found. Search and select an area from the directory.');

    const meetingOptions = [...new Set(dto.meetingOptions || [])];
    if (!meetingOptions.length || meetingOptions.some((option) => !["INCALL", "OUTCALL"].includes(option))) {
      throw new ConflictException("Select at least one meeting option: incalls or outcalls.");
    }
    const serviceIds = [...new Set(dto.serviceIds || [])];
    const selectedServices = serviceIds.length
      ? await this.prisma.service.findMany({ where: { id: { in: serviceIds }, isActive: true } })
      : [];
    if (selectedServices.length !== serviceIds.length) {
      throw new NotFoundException('One or more selected services are unavailable. Refresh the service list and try again.');
    }

    const role = dto.listingType === 'AGENCY' ? 'AGENCY_ADMIN' : 'MODEL';
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.modelProfile.create({
        data: {
          userId: id, displayName: dto.displayName.trim(),
          shortDescription: dto.shortDescription?.trim() || null,
          description: dto.description?.trim() || null, gender: dto.gender,
          orientation: dto.orientation, interestedIn: dto.interestedIn,
          age: dto.age, heightCm: dto.heightCm, weightKg: dto.weightKg,
          bodyType: dto.bodyType?.trim() || null, nationality: dto.nationality?.trim() || null,
          phone: dto.phone.trim(), whatsapp: dto.whatsapp?.trim() || null,
          areaId: selectedArea.id, county: selectedArea.county.name, area: selectedArea.name,
          services: selectedServices.map((service) => service.name),
          serviceRecords: { create: selectedServices.map((service) => ({ serviceId: service.id })) },
          workingDays: dto.workingDays || [],
          workingHours: dto.workingHours?.trim() || null,
          profilePhotoUrl: dto.profilePhotoUrl.trim(),
          galleryImageUrls: dto.galleryImageUrls || [],
          introVideoUrl: dto.introVideoUrl?.trim() || dto.portfolioVideoUrls?.[0] || null,
          portfolioVideoUrls: dto.portfolioVideoUrls || (dto.introVideoUrl ? [dto.introVideoUrl] : []),
          meetingOptions, incallRate: dto.incallRate ?? null, outcallRate: dto.outcallRate ?? null,
        },
      });
      let agencyId: string | null = null;
      if (dto.listingType === 'AGENCY') {
        const name = dto.agencyName!.trim();
        const baseSlug = name.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'agency';
        const agency = await tx.agency.create({
          data: {
            name, slug: `${baseSlug}-${id.slice(-6)}`,
            description: dto.agencyDescription?.trim() || dto.description?.trim() || null,
            phone: dto.phone.trim(), email: dto.agencyEmail?.trim().toLowerCase() || user.email,
            areaId: selectedArea.id, county: selectedArea.county.name, area: selectedArea.name, ownerId: id,
          },
        });
        agencyId = agency.id;
      }

      const baseListingSlug = dto.displayName.trim().toLowerCase().normalize('NFKD')
        .replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '').slice(0, 70) || 'advert';
      await tx.listing.create({
        data: {
          slug: `${baseListingSlug}-${id.slice(-6)}`,
          name: dto.displayName.trim(),
          shortDescription: dto.shortDescription?.trim() || null,
          description: dto.description?.trim() || null,
          listingType: dto.listingType, status: 'PENDING',
          gender: dto.gender, orientation: dto.orientation, interestedIn: dto.interestedIn,
          age: dto.age, heightCm: dto.heightCm, weightKg: dto.weightKg,
          bodyType: dto.bodyType?.trim() || null,
          nationality: dto.nationality?.trim() || null,
          phone: dto.phone.trim(), whatsapp: dto.whatsapp?.trim() || null,
          county: selectedArea.county.name, area: selectedArea.name,
          services: selectedServices.map((service) => service.name),
          workingDays: dto.workingDays || [], workingHours: dto.workingHours?.trim() || null,
          ownerId: id, agencyId, meetingOptions,
          incallRate: dto.incallRate ?? null, outcallRate: dto.outcallRate ?? null,
          isPublished: false,
          media: { create: [
            { url: dto.profilePhotoUrl.trim(), type: 'IMAGE', sortOrder: 0 },
            ...(dto.galleryImageUrls || []).map((url, index) => ({ url, type: 'IMAGE' as const, sortOrder: index + 1 })),
            ...(dto.portfolioVideoUrls || (dto.introVideoUrl ? [dto.introVideoUrl] : [])).map((url, index) => ({ url, type: 'VIDEO' as const, sortOrder: index })),
          ] },
        },
      });
      return tx.user.update({ where: { id }, data: { role } });
    });
    return publicUser(updated);
  }

  async listUsers() {
    return this.prisma.user.findMany({
      select: { id: true, displayName: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async updateRole(id: string, role: 'USER' | 'MODEL' | 'AGENCY_ADMIN' | 'SUPER_ADMIN') {
    const user = await this.prisma.user.update({ where: { id }, data: { role } });
    return publicUser(user);
  }

  private async issueSession(user: any) {
    const token = await this.jwt.signAsync({ sub: user.id, email: user.email, role: user.role });
    return { user: publicUser(user), token };
  }
}
