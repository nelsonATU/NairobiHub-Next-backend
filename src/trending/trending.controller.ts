import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { TrendingPostType, TrendingVideoStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

type PostBody = { media?: Array<{ type: 'IMAGE' | 'VIDEO'; url: string; thumbnailUrl?: string | null; description?: string; sortOrder?: number }>; title?: string; slug?: string; type?: TrendingPostType; description?: string; content?: string; category?: string; tags?: string[]; videoUrl?: string | null; imageUrls?: string[]; thumbnailUrl?: string | null; priority?: number; isFeatured?: boolean; status?: TrendingVideoStatus };
const https = (value?: string | null) => !value || /^https:\/\//i.test(value);
const slugify = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 150);

async function uniqueSlug(prisma: PrismaService, value: string, excludeId?: string): Promise<string> {
  const base = slugify(value) || 'post';
  let candidate = base;
  let suffix = 2;
  while (await prisma.trendingVideo.findFirst({ where: { slug: candidate, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { id: true } })) {
    const tail = `-${suffix++}`;
    candidate = `${base.slice(0, 150 - tail.length)}${tail}`;
  }
  return candidate;
}

@Controller('trending')
export class TrendingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async publicPosts(@Query('q') q?: string, @Query('type') type?: TrendingPostType, @Query('category') category?: string, @Query('page') page = '1', @Query('limit') limit = '12') {
    const take = Math.min(30, Math.max(1, Number(limit) || 12));
    const skip = (Math.max(1, Number(page) || 1) - 1) * take;
    const where = { status: TrendingVideoStatus.PUBLISHED, ...(Object.values(TrendingPostType).includes(type as TrendingPostType) ? { type: type as TrendingPostType } : {}), ...(category ? { category: { equals: category, mode: 'insensitive' as const } } : {}), ...(q?.trim() ? { OR: [{ title: { contains: q.trim(), mode: 'insensitive' as const } }, { description: { contains: q.trim(), mode: 'insensitive' as const } }, { content: { contains: q.trim(), mode: 'insensitive' as const } }, { tags: { has: q.trim().toLowerCase() } }] } : {}) };
    const [items,total] = await this.prisma.$transaction([
      this.prisma.trendingVideo.findMany({ where, orderBy: [{ isFeatured: 'desc' }, { priority: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }], skip, take, select: { id: true, slug: true, type: true, title: true, description: true, content: true, category: true, tags: true, videoUrl: true, imageUrls: true, thumbnailUrl: true, media: { orderBy: { sortOrder: 'asc' } }, isFeatured: true, impressionCount: true, viewCount: true, publishedAt: true, createdAt: true } }),
      this.prisma.trendingVideo.count({ where }),
    ]);
    return { items, total, page: Math.max(1, Number(page) || 1), limit: take, totalPages: Math.ceil(total / take) };
  }

  @Get('post/:slug')
  async publicPost(@Param('slug') slug: string) {
    const post = await this.prisma.trendingVideo.findFirst({ where: { slug, status: TrendingVideoStatus.PUBLISHED }, select: { id: true, slug: true, type: true, title: true, description: true, content: true, category: true, tags: true, videoUrl: true, imageUrls: true, thumbnailUrl: true, media: { orderBy: { sortOrder: 'asc' } }, isFeatured: true, viewCount: true, publishedAt: true, createdAt: true } });
    if (!post) throw new NotFoundException('Trending post not found.');
    return post;
  }

  @Get('post/:slug/comments')
  async publicComments(@Param('slug') slug: string) {
    const post = await this.prisma.trendingVideo.findFirst({ where: { slug, status: TrendingVideoStatus.PUBLISHED }, select: { id: true } });
    if (!post) throw new NotFoundException('Trending post not found.');
    return this.prisma.trendingComment.findMany({
      where: { postId: post.id, status: 'APPROVED', parentId: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, authorName: true, content: true, createdAt: true, replies: { where: { status: 'APPROVED' }, orderBy: { createdAt: 'asc' }, select: { id: true, authorName: true, content: true, createdAt: true } } },
    });
  }

  @Post('post/:slug/comments')
  async addPublicComment(@Param('slug') slug: string, @Body() body: { authorName?: string; authorEmail?: string; content?: string; parentId?: string }) {
    const post = await this.prisma.trendingVideo.findFirst({ where: { slug, status: TrendingVideoStatus.PUBLISHED }, select: { id: true } });
    if (!post) throw new NotFoundException('Trending post not found.');
    const authorName = body.authorName?.trim();
    const content = body.content?.trim();
    if (!authorName || authorName.length > 80) throw new BadRequestException('Enter a name of up to 80 characters.');
    if (!content || content.length > 2000) throw new BadRequestException('Comment must contain 1–2000 characters.');
    if (body.authorEmail && (body.authorEmail.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(body.authorEmail))) throw new BadRequestException('Enter a valid email address.');
    if (body.parentId) {
      const parent = await this.prisma.trendingComment.findFirst({ where: { id: body.parentId, postId: post.id, status: 'APPROVED' }, select: { id: true, parentId: true } });
      if (!parent || parent.parentId) throw new BadRequestException('Invalid comment reply target.');
    }
    return this.prisma.trendingComment.create({ data: { postId: post.id, parentId: body.parentId || null, authorName, authorEmail: body.authorEmail?.trim() || null, content }, select: { id: true, authorName: true, content: true, createdAt: true } });
  }

  @Get('admin/comments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async adminComments() {
    return this.prisma.trendingComment.findMany({ orderBy: { createdAt: 'desc' }, include: { post: { select: { id: true, title: true, slug: true } } } });
  }

  @Patch('admin/comments/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderateComment(@Param('id') id: string, @Body() body: { status?: 'APPROVED' | 'HIDDEN' }) {
    if (!['APPROVED', 'HIDDEN'].includes(body.status || '')) throw new BadRequestException('Invalid comment status.');
    const result = await this.prisma.trendingComment.updateMany({ where: { id }, data: { status: body.status } });
    if (!result.count) throw new NotFoundException('Comment not found.');
    return this.prisma.trendingComment.findUnique({ where: { id } });
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async adminPosts() {
    return this.prisma.trendingVideo.findMany({ orderBy: [{ status: 'asc' }, { isFeatured: 'desc' }, { priority: 'desc' }, { createdAt: 'desc' }], include: { media: { orderBy: { sortOrder: 'asc' } }, createdBy: { select: { id: true, displayName: true, email: true } } } });
  }

  @Post('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async create(@CurrentUser() user: { id: string }, @Body() body: PostBody) {
    const title = body.title?.trim();
    const type = body.type || TrendingPostType.VIDEO;
    if (!title) throw new BadRequestException('A title is required.');
    if (!Object.values(TrendingPostType).includes(type)) throw new BadRequestException('Invalid post type.');
    if (type === TrendingPostType.VIDEO && !https(body.videoUrl)) throw new BadRequestException('Video URL must use HTTPS.');
    if (type === TrendingPostType.VIDEO && !body.videoUrl) throw new BadRequestException('A video post requires a video file.');
    if (type === TrendingPostType.IMAGE && !(body.imageUrls?.length)) throw new BadRequestException('An image post requires at least one image.');
    if (type === TrendingPostType.ARTICLE && !body.content?.trim()) throw new BadRequestException('An article requires written content.');
    if (!https(body.videoUrl) || !https(body.thumbnailUrl) || (body.imageUrls || []).some(url => !https(url))) throw new BadRequestException('Media URLs must use HTTPS.');
    if ((body.media || []).some(m => !['IMAGE', 'VIDEO'].includes(m.type || '') || !m.url || !https(m.url) || !https(m.thumbnailUrl))) throw new BadRequestException('Each gallery item must have a valid image or video URL.');
    const slug = await uniqueSlug(this.prisma, body.slug?.trim() || title);
    if (!slug) throw new BadRequestException('A valid slug is required.');
    return this.prisma.trendingVideo.create({ data: { title, slug, type, description: body.description?.trim() || null, content: body.content?.trim() || null, category: body.category?.trim() || null, tags: (body.tags || []).map(t => t.trim().toLowerCase()).filter(Boolean), videoUrl: body.videoUrl || null, imageUrls: body.imageUrls || [], thumbnailUrl: body.thumbnailUrl || null, isFeatured: !!body.isFeatured, priority: Math.max(0, Math.trunc(Number(body.priority) || 0)), status: body.status === TrendingVideoStatus.PUBLISHED ? TrendingVideoStatus.PUBLISHED : TrendingVideoStatus.DRAFT, publishedAt: body.status === TrendingVideoStatus.PUBLISHED ? new Date() : null, createdById: user.id, media: body.media?.length ? { create: body.media.map((m, index) => ({ type: m.type, url: m.url, thumbnailUrl: m.thumbnailUrl || null, description: m.description?.trim() || null, sortOrder: Number.isFinite(m.sortOrder) ? m.sortOrder : index })) } : undefined } });
  }

  @Patch('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async update(@Param('id') id: string, @Body() body: PostBody) {
    const current = await this.prisma.trendingVideo.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Trending post not found.');
    const type = body.type || current.type;
    const title = body.title?.trim() || current.title;
    const videoUrl = body.videoUrl === undefined ? current.videoUrl : body.videoUrl;
    const imageUrls = body.imageUrls === undefined ? current.imageUrls : body.imageUrls;
    const content = body.content === undefined ? current.content : body.content;
    if (type === TrendingPostType.VIDEO && !videoUrl) throw new BadRequestException('A video post requires a video file.');
    if (type === TrendingPostType.IMAGE && !imageUrls.length) throw new BadRequestException('An image post requires at least one image.');
    if (type === TrendingPostType.ARTICLE && !content?.trim()) throw new BadRequestException('An article requires written content.');
    if (!https(videoUrl) || !https(body.thumbnailUrl) || imageUrls.some(url => !https(url))) throw new BadRequestException('Media URLs must use HTTPS.');
    if ((body.media || []).some(m => !['IMAGE', 'VIDEO'].includes(m.type || '') || !m.url || !https(m.url) || !https(m.thumbnailUrl))) throw new BadRequestException('Each gallery item must have a valid image or video URL.');
    const slug = body.slug?.trim() ? await uniqueSlug(this.prisma, body.slug.trim(), id) : body.title ? await uniqueSlug(this.prisma, title, id) : current.slug;
    if (body.status === TrendingVideoStatus.PUBLISHED && current.status !== TrendingVideoStatus.PUBLISHED && !slug) throw new BadRequestException('A valid slug is required.');
    return this.prisma.trendingVideo.update({ where: { id }, data: { ...(body.title !== undefined ? { title } : {}), ...(body.slug !== undefined || body.title !== undefined ? { slug } : {}), ...(body.type !== undefined ? { type } : {}), ...(body.description !== undefined ? { description: body.description.trim() || null } : {}), ...(body.content !== undefined ? { content: body.content.trim() || null } : {}), ...(body.category !== undefined ? { category: body.category.trim() || null } : {}), ...(body.tags !== undefined ? { tags: body.tags.map(t => t.trim().toLowerCase()).filter(Boolean) } : {}), ...(body.videoUrl !== undefined ? { videoUrl: body.videoUrl } : {}), ...(body.imageUrls !== undefined ? { imageUrls: body.imageUrls } : {}), ...(body.thumbnailUrl !== undefined ? { thumbnailUrl: body.thumbnailUrl } : {}), ...(body.media !== undefined ? { media: { deleteMany: {}, ...(body.media.length ? { create: body.media.map((m, index) => ({ type: m.type, url: m.url, thumbnailUrl: m.thumbnailUrl || null, description: m.description?.trim() || null, sortOrder: Number.isFinite(m.sortOrder) ? m.sortOrder : index })) } : {}) } } : {}), ...(body.priority !== undefined ? { priority: Math.max(0, Math.trunc(Number(body.priority) || 0)) } : {}), ...(body.isFeatured !== undefined ? { isFeatured: !!body.isFeatured } : {}), ...(body.status !== undefined ? { status: body.status, publishedAt: body.status === TrendingVideoStatus.PUBLISHED ? (current.publishedAt || new Date()) : null } : {}) } });
  }

  @Delete('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.deleteMany({ where: { id } });
    if (!result.count) throw new NotFoundException('Trending post not found.');
    return { success: true };
  }

  @Post(':id/impression')
  async impression(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.updateMany({ where: { id, status: TrendingVideoStatus.PUBLISHED }, data: { impressionCount: { increment: 1 } } });
    if (!result.count) throw new NotFoundException('Trending post not found.');
    return { success: true };
  }

  @Post(':id/view')
  async view(@Param('id') id: string) {
    const result = await this.prisma.trendingVideo.updateMany({ where: { id, status: TrendingVideoStatus.PUBLISHED }, data: { viewCount: { increment: 1 } } });
    if (!result.count) throw new NotFoundException('Trending post not found.');
    const post = await this.prisma.trendingVideo.findUnique({ where: { id }, select: { viewCount: true } });
    return { success: true, viewCount: post?.viewCount ?? 0 };
  }
}
