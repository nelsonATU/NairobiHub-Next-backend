import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

type UserContext = { id: string; role?: UserRole };
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const validTarget = (type: string) => type === 'listings' || type === 'agencies';

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly prisma: PrismaService) {}

  private async targetListingIds(type: string, id: string) {
    if (type === 'listings') {
      const listing = await this.prisma.listing.findUnique({ where: { id }, select: { id: true } });
      if (!listing) throw new NotFoundException('Feedback target not found.');
      return [listing.id];
    }
    const agency = await this.prisma.agency.findUnique({ where: { id }, select: { listings: { select: { id: true } } } });
    if (!agency) throw new NotFoundException('Feedback target not found.');
    return agency.listings.map((listing) => listing.id);
  }

  private async writableListingId(type: string, id: string) {
    const ids = await this.targetListingIds(type, id);
    if (!ids.length) throw new BadRequestException('This agency has no escort listings yet, so feedback cannot be submitted.');
    return ids[0];
  }

  @Get('admin/pending')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async adminQueue() {
    const [comments, reviews, reports] = await Promise.all([
      this.prisma.listingComment.findMany({ where: { status: 'APPROVED' }, include: { listing: { select: { name: true } }, _count: { select: { reports: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.listingReview.findMany({ where: { status: 'APPROVED' }, include: { listing: { select: { name: true } }, _count: { select: { reports: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.feedbackReport.findMany({ where: { status: 'OPEN' }, include: { comment: true, review: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]);
    return { comments, reviews, reports };
  }

  @Get(':targetType/:targetId')
  async getListingFeedback(@Param('targetType') targetType: string, @Param('targetId') targetId: string) {
    if (!validTarget(targetType)) throw new NotFoundException('Feedback target not found.');
    const listingIds = await this.targetListingIds(targetType, targetId);
    const [comments, reviews, aggregate] = await Promise.all([
      this.prisma.listingComment.findMany({
        where: { listingId: { in: listingIds }, status: 'APPROVED', parentId: null },
        include: { replies: { where: { status: 'APPROVED' }, orderBy: { createdAt: 'asc' } }, _count: { select: { reports: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.listingReview.findMany({ where: { listingId: { in: listingIds }, status: 'APPROVED' }, include: { _count: { select: { reports: true } } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.listingReview.aggregate({ where: { listingId: { in: listingIds }, status: 'APPROVED' }, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    return { comments, reviews, summary: { reviewCount: aggregate._count._all, averageRating: aggregate._avg.rating === null ? null : Math.round(aggregate._avg.rating * 10) / 10 } };
  }

  @Post(':targetType/:targetId/comments')
  async createComment(@Param('targetType') targetType: string, @Param('targetId') targetId: string, @Body() body: any) {
    if (!validTarget(targetType)) throw new NotFoundException('Feedback target not found.');
    const listingId = await this.writableListingId(targetType, targetId);
    if (clean(body.website, 200)) return { success: true };
    const authorName = clean(body.authorName, 60), authorEmail = clean(body.authorEmail, 254), content = clean(body.content, 1500);
    if (authorName.length < 2 || content.length < 5) throw new BadRequestException('Enter your name and a comment of at least 5 characters.');
    const parentId = clean(body.parentId, 64) || null;
    if (parentId) {
      const parent = await this.prisma.listingComment.findFirst({ where: { id: parentId, listingId, status: 'APPROVED' } });
      if (!parent) throw new NotFoundException('The comment you are replying to was not found.');
    }
    return this.prisma.listingComment.create({ data: { listingId, parentId, authorName, authorEmail: authorEmail || null, content } });
  }

  @Post(':targetType/:targetId/reviews')
  async createReview(@Param('targetType') targetType: string, @Param('targetId') targetId: string, @Body() body: any) {
    if (!validTarget(targetType)) throw new NotFoundException('Feedback target not found.');
    const listingId = await this.writableListingId(targetType, targetId);
    if (clean(body.website, 200)) return { success: true };
    const authorName = clean(body.authorName, 60), authorEmail = clean(body.authorEmail, 254), content = clean(body.content, 1500);
    if (authorName.length < 2 || content.length < 10) throw new BadRequestException('Provide your name and a review of at least 10 characters.');
    const since = new Date(); since.setHours(0, 0, 0, 0);
    const duplicate = await this.prisma.listingReview.findFirst({ where: { listingId, authorName: { equals: authorName, mode: 'insensitive' }, ...(authorEmail ? { authorEmail: { equals: authorEmail, mode: 'insensitive' } } : {}), createdAt: { gte: since } } });
    if (duplicate) throw new BadRequestException('You have already submitted a review for this listing today.');
    return this.prisma.listingReview.create({ data: { listingId, authorName, authorEmail: authorEmail || null, title: clean(body.title, 100) || null, content } });
  }

  @Post('comments/:commentId/replies')
  @UseGuards(JwtAuthGuard)
  async ownerReply(@Param('commentId') commentId: string, @CurrentUser() user: UserContext, @Body() body: any) {
    const parent = await this.prisma.listingComment.findUnique({ where: { id: commentId }, include: { listing: { include: { agency: true } } } });
    if (!parent) throw new NotFoundException('Comment not found.');
    if (parent.listing.ownerId !== user.id && parent.listing.agency?.ownerId !== user.id) throw new ForbiddenException('Only the listing or agency owner can post an official response.');
    const content = clean(body.content, 1500);
    if (content.length < 5) throw new BadRequestException('Response must contain at least 5 characters.');
    return this.prisma.listingComment.create({ data: { listingId: parent.listingId, parentId: parent.id, authorName: parent.listing.name, content, isOwnerReply: true } });
  }

  @Post(':kind/:id/report')
  async report(@Param('kind') kind: string, @Param('id') id: string, @Body() body: any) {
    const reason = clean(body.reason, 500);
    if (reason.length < 5) throw new BadRequestException('Please describe the concern in at least 5 characters.');
    if (kind === 'comments') {
      const item = await this.prisma.listingComment.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('Comment not found.');
      return this.prisma.feedbackReport.create({ data: { commentId: id, reason } });
    }
    if (kind === 'reviews') {
      const item = await this.prisma.listingReview.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('Review not found.');
      return this.prisma.feedbackReport.create({ data: { reviewId: id, reason } });
    }
    throw new NotFoundException('Feedback item not found.');
  }

  @Patch('admin/:kind/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderate(@Param('kind') kind: string, @Param('id') id: string, @Body() body: any) {
    if (!['APPROVED', 'HIDDEN'].includes(body.status)) throw new BadRequestException('Invalid feedback status.');
    if (kind === 'comments') return this.prisma.listingComment.update({ where: { id }, data: { status: body.status } });
    if (kind === 'reviews') return this.prisma.listingReview.update({ where: { id }, data: { status: body.status } });
    throw new NotFoundException('Feedback item not found.');
  }

  @Delete('admin/:kind/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('kind') kind: string, @Param('id') id: string) {
    if (kind === 'comments') return this.prisma.listingComment.delete({ where: { id } });
    if (kind === 'reviews') return this.prisma.listingReview.delete({ where: { id } });
    throw new NotFoundException('Feedback item not found.');
  }

  @Patch('admin/reports/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async resolveReport(@Param('id') id: string, @Body() body: any) {
    if (!['REVIEWED', 'DISMISSED'].includes(body.status)) throw new BadRequestException('Invalid report status.');
    return this.prisma.feedbackReport.update({ where: { id }, data: { status: body.status } });
  }
}
