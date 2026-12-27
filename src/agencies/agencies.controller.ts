import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('agencies')
export class AgenciesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    return this.prisma.agency.findMany({
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        county: true,
        area: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { listings: true } },
      },
      orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
    });
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    const agency = await this.prisma.agency.findFirst({
      where: { OR: [{ slug }, { id: slug }] },
      include: {
        listings: {
          include: {
            media: { orderBy: { sortOrder: 'asc' } },
            subscriptions: {
              include: { plan: true },
              orderBy: { updatedAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { updatedAt: 'desc' },
        },
      },
    });
    if (!agency) throw new NotFoundException('Agency not found.');
    return agency;
  }
}
