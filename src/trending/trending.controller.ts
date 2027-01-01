import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { TrendingVideoStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('trending')
export class TrendingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async publicVideos() {
    return this.prisma.trendingVideo.findMany({
      where: { status: TrendingVideoStatus.PUBLISHED },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, title: true, description: true, videoUrl: true, thumbnailUrl: true, priority: true, impressionCount: true, viewCount: true, createdAt: true },
    });
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async adminVideos() {
    return this.prisma.trendingVideo.findMany({
      orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
      include: { createdBy: { select: { id: true, displayName: true, email: true } } },
    });
  }

  @Post('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async create(@CurrentUser() user: { id: string }, @Body() body: { title?: string; description?: string; videoUrl?: string; thumbnailUrl?: string; priority?: number; status?: TrendingVideoStatus }) {
    const title = body.title?.trim();
    if (!title || !body.videoUrl || !/^https:\/\//i.test(body.videoUrl)) throw new BadRequestException('A title and valid HTTPS video URL are required.');
    if (body.thumbnailUrl && !/^https:\/\//i.test(body.thumbnailUrl)) throw new BadRequestException('Thumbnail URL must use HTTPS.');
    return this.prisma.trendingVideo.create({
      data: { title, description: body.description?.trim() || null, videoUrl: body.videoUrl, thumbnailUrl: body.thumbnailUrl || null, priority: Math.max(0, Math.trunc(Number(body.priority) || 0)), status: body.status === TrendingVideoStatus.PUBLISHED ? TrendingVideoStatus.PUBLISHED : TrendingVideoStatus.DRAFT, createdById: user.id },
    });
  }

  @Patch('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async update(@Param('id') id: string, @Body() body: { title?: string; description?: string; videoUrl?: string; thumbnailUrl?: string | null; priority?: number; status?: TrendingVideoStatus }) {
    const current = await this.prisma.trendingVideo.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException('Trending video not found.');
    if (body.videoUrl && !/^https:\/\//i.test(body.videoUrl)) throw new BadRequestException('Video URL must use HTTPS.');
    if (body.thumbnailUrl && !/^https:\/\//i.test(body.thumbnailUrl)) throw new BadRequestException('Thumbnail URL must use HTTPS.');
    if (body.status && !Object.values(TrendingVideoStatus).includes(body.status)) throw new BadRequestException('Invalid promotion status.');
    return this.prisma.trendingVideo.update({ where: { id }, data: {
      ...(body.title !== undefined ? { title: body.title.trim() } : {}),
      ...(body.description !== undefined ? { description: body.description.trim() || null } : {}),
      ...(body.videoUrl !== undefined ? { videoUrl: body.videoUrl } : {}),
      ...(body.thumbnailUrl !== undefined ? { thumbnailUrl: body.thumbnailUrl || null } : {}),
      ...(body.priority !== undefined ? { priority: Math.max(0, Math.trunc(Number(body.priority) || 0)) } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    } });
  }

  @Delete('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.deleteMany({ where: { id } });
    if (!result.count) throw new NotFoundException('Trending video not found.');
    return { success: true };
  }

  @Post(':id/impression')
  async impression(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.updateMany({ where: { id, status: TrendingVideoStatus.PUBLISHED }, data: { impressionCount: { increment: 1 } } });
    if (!result.count) throw new NotFoundException('Trending video not found.');
    return { success: true };
  }

  @Post(':id/view')
  async view(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.updateMany({ where: { id, status: TrendingVideoStatus.PUBLISHED }, data: { viewCount: { increment: 1 } } });
    if (!result.count) throw new NotFoundException('Trending video not found.');
    const video = await this.prisma.trendingVideo.findUnique({ where: { id }, select: { viewCount: true } });
    return { success: true, viewCount: video?.viewCount ?? 0 };
  }
}
