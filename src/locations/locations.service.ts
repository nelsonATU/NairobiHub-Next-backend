import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async counties() {
    const counties = await this.prisma.county.findMany({
      select: { id: true, code: true, name: true, slug: true },
      orderBy: { name: 'asc' },
    });
    return { counties };
  }

  async areasByCounty(countySlug: string) {
    const slug = countySlug.trim();
    if (!slug) return { areas: [] };
    const areas = await this.prisma.area.findMany({
      where: { county: { slug } },
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
    });
    return { areas };
  }

  async searchAreas(query: string) {
    const q = query.trim();
    if (q.length < 2) return { areas: [], message: 'Enter at least 2 characters to search areas.' };

    const areas = await this.prisma.area.findMany({
      where: { name: { contains: q, mode: 'insensitive' } },
      select: {
        id: true,
        name: true,
        slug: true,
        county: { select: { id: true, code: true, name: true, slug: true } },
      },
      orderBy: [{ name: 'asc' }, { county: { name: 'asc' } }],
      take: 20,
    });
    return { areas };
  }
}
