import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ServicesService {
  private readonly logger = new Logger(ServicesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list() {
    try {
      const services = await this.prisma.service.findMany({
        where: { isActive: true },
        select: { id: true, name: true, slug: true, description: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      });
      return { services };
    } catch (error) {
      this.logger.error(
        'Failed to load the service catalogue from the database.',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}
