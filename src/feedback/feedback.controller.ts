import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException,
  Param, Patch, Post, Req, UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { createHmac } from 'crypto';
import { FeedbackReportStatus, FeedbackStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

type TargetType = 'listings' | 'agencies';
type GuestBody = {
  authorName?: string; authorEmail?: string; content?: string; title?: string;
  rating?: number; parentId?: string; website?: string;
};
type AuthUser = { id: string };

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly prisma: PrismaService) {}

  private ipHash(request: Request) {
    const forwarded = request.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim()
      || request.ip || 'unknown';
    const secret = process.env.FEEDBACK_IP_SALT || process.env.JWT_SECRET;
    if (!secret) throw new ForbiddenException('Feedback protection is not configured.');
    return createHmac('sha256', secret).update(ip).digest('hex');
  }

  private validateGuest(body: GuestBody) {
    if (body.website?.trim()) throw new BadRequestException('Unable to submit this request.');
    const authorName = String(body.authorName || '').trim();
    const authorEmail = String(body.authorEmail || '').trim().toLowerCase();
    const content = String(body.content || '').trim();
    if (authorName.length < 2 || authorName.length > 60) throw new BadRequestException('Enter a name between 2 and 60 characters.');
    if (authorEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail) || authorEmail.length > 254)) {
      throw new BadRequestException('Enter a valid email address or leave it blank.');
    }
    if (content.length < 5 || content.length > 1500) throw new BadRequestException('Your message must contain between 5 and 1,500 characters.');
    return { authorName, authorEmail: authorEmail || null, content };
  }

  private async target(type: TargetType, id: string) {
    const now = new Date();
    if (type === 'listings') {
      // Preview/testing branch: feedback is enabled for inactive listings too,
      // so QA can exercise comments and reviews before a listing is published.
      const listing = await this.prisma.listing.findUnique({
        where: { id },
        select: { id: true, ownerId: true },
      });
      if (!listing) throw new NotFoundException('This listing is not available for public feedback.');
      return { listingId: listing.id, agencyId: null, ownerId: listing.ownerId };
    }
    const agency = await this.prisma.agency.findFirst({
      where: { id, subscriptions: { some: { status: 'ACTIVE', expiresAt: { gt: now } } } },
      select: { id: true, ownerId: true },
    });
    if (!agency) throw new NotFoundException('This agency is not available for public feedback.');
    return { listingId: null, agencyId: agency.id, ownerId: agency.ownerId };
  }

  private targetWhere(type: TargetType, id: string) {
    return type === 'listings' ? { listingId: id } : { agencyId: id };
  }

  private async publicFeedback(type: TargetType, id: string) {
    await this.target(type, id);
    const where = { ...this.targetWhere(type, id), status: { in: [FeedbackStatus.APPROVED, FeedbackStatus.PENDING] } };
    const [comments, reviews, aggregate] = await Promise.all([
      this.prisma.listingComment.findMany({
        where: { ...where, parentId: null },
        select: {
          id: true, authorName: true, content: true, isOwnerReply: true, createdAt: true,
          replies: {
            where: { status: { in: [FeedbackStatus.APPROVED, FeedbackStatus.PENDING] } },
            select: { id: true, authorName: true, content: true, isOwnerReply: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.listingReview.findMany({
        where,
        select: { id: true, authorName: true, rating: true, title: true, content: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.listingReview.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    return {
      comments,
      reviews,
      summary: {
        reviewCount: aggregate._count._all,
        averageRating: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
        ratingTotal: aggregate._avg.rating ? aggregate._avg.rating * aggregate._count._all : 0,
      },
    };
  }

  @Get('admin/pending')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async pendingModeration() {
    const [comments, reviews, reports] = await Promise.all([
      this.prisma.listingComment.findMany({
        where: {},
        include: { listing: { select: { name: true, slug: true } }, agency: { select: { name: true, slug: true } }, _count: { select: { reports: true } } },
        orderBy: { createdAt: 'asc' }, take: 100,
      }),
      this.prisma.listingReview.findMany({
        where: {},
        include: { listing: { select: { name: true, slug: true } }, agency: { select: { name: true, slug: true } }, _count: { select: { reports: true } } },
        orderBy: { createdAt: 'asc' }, take: 100,
      }),
      this.prisma.feedbackReport.findMany({
        where: { status: FeedbackReportStatus.OPEN },
        include: { comment: { select: { id: true, content: true } }, review: { select: { id: true, content: true, rating: true } } },
        orderBy: { createdAt: 'asc' }, take: 100,
      }),
    ]);
    return { comments, reviews, reports };
  }

  @Get('listings/:id')
  async listingFeedback(@Param('id') id: string) {
    return this.publicFeedback('listings', id);
  }

  @Get('agencies/:id')
  async agencyFeedback(@Param('id') id: string) {
    return this.publicFeedback('agencies', id);
  }

  @Post('listings/:id/comments')
  async listingComment(@Param('id') id: string, @Body() body: GuestBody, @Req() request: Request) {
    return this.createComment('listings', id, body, request);
  }

  @Post('agencies/:id/comments')
  async agencyComment(@Param('id') id: string, @Body() body: GuestBody, @Req() request: Request) {
    return this.createComment('agencies', id, body, request);
  }

  private async createComment(type: TargetType, id: string, body: GuestBody, request: Request) {
    const target = await this.target(type, id);
    const guest = this.validateGuest(body);
    const ipHash = this.ipHash(request);
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await this.prisma.listingComment.count({
      where: { authorIpHash: ipHash, createdAt: { gte: since } },
    });
    if (recent >= 5) throw new BadRequestException('You have reached the comment limit. Please try again later.');
    if (body.parentId) {
      const parent = await this.prisma.listingComment.findFirst({
        where: { id: body.parentId, status: { in: [FeedbackStatus.APPROVED, FeedbackStatus.PENDING] }, ...this.targetWhere(type, id) },
        select: { id: true },
      });
      if (!parent) throw new NotFoundException('The comment you are replying to is unavailable.');
    }
    const comment = await this.prisma.listingComment.create({
      data: {
        ...guest, content: guest.content, ...this.targetWhere(type, id),
        parentId: body.parentId || null, authorIpHash: ipHash, status: FeedbackStatus.APPROVED,
      },
      select: { id: true, status: true, createdAt: true },
    });
    return { comment, message: 'Your comment is now published.' };
  }

  @Post('listings/:id/reviews')
  async listingReview(@Param('id') id: string, @Body() body: GuestBody, @Req() request: Request) {
    return this.createReview('listings', id, body, request);
  }

  @Post('agencies/:id/reviews')
  async agencyReview(@Param('id') id: string, @Body() body: GuestBody, @Req() request: Request) {
    return this.createReview('agencies', id, body, request);
  }

  private async createReview(type: TargetType, id: string, body: GuestBody, request: Request) {
    await this.target(type, id);
    const guest = this.validateGuest(body);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BadRequestException('Choose a rating from 1 to 5 stars.');
    const title = String(body.title || '').trim();
    if (title.length > 100) throw new BadRequestException('Review title must be 100 characters or fewer.');
    if (guest.content.length < 10) throw new BadRequestException('Please provide at least 10 characters of review detail.');
    const ipHash = this.ipHash(request);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.prisma.listingReview.count({
      where: { authorIpHash: ipHash, createdAt: { gte: since }, ...this.targetWhere(type, id) },
    });
    if (recent >= 1) throw new BadRequestException('A review has already been submitted from this connection for this listing today.');
    const review = await this.prisma.listingReview.create({
      data: { ...guest, rating, title: title || null, ...this.targetWhere(type, id), authorIpHash: ipHash, status: FeedbackStatus.APPROVED },
      select: { id: true, status: true, createdAt: true },
    });
    return { review, message: 'Your review is now published.' };
  }

  @Post('comments/:id/replies')
  @UseGuards(JwtAuthGuard)
  async ownerReply(@Param('id') id: string, @CurrentUser() user: AuthUser, @Body() body: { content?: string }) {
    const parent = await this.prisma.listingComment.findUnique({ where: { id } });
    if (!parent || parent.status !== FeedbackStatus.APPROVED) throw new NotFoundException('Comment not found.');
    const ownerId = parent.listingId
      ? (await this.prisma.listing.findUnique({ where: { id: parent.listingId }, select: { ownerId: true } }))?.ownerId
      : (await this.prisma.agency.findUnique({ where: { id: parent.agencyId! }, select: { ownerId: true } }))?.ownerId;
    if (ownerId !== user.id) throw new ForbiddenException('Only the listing or agency owner can post an owner response.');
    const content = String(body.content || '').trim();
    if (content.length < 5 || content.length > 1500) throw new BadRequestException('Your reply must contain between 5 and 1,500 characters.');
    const account = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true, email: true } });
    const reply = await this.prisma.listingComment.create({
      data: {
        listingId: parent.listingId, agencyId: parent.agencyId, parentId: parent.id,
        authorName: account?.displayName || 'Listing owner', authorEmail: account?.email,
        content, isOwnerReply: true, status: FeedbackStatus.APPROVED,
      },
      select: { id: true, status: true, createdAt: true },
    });
    return { reply, message: 'Your response is now published.' };
  }

  @Post('comments/:id/report')
  async reportComment(@Param('id') id: string, @Body() body: { reason?: string; reporterName?: string; reporterEmail?: string }, @Req() request: Request) {
    const comment = await this.prisma.listingComment.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!comment || comment.status !== FeedbackStatus.APPROVED) throw new NotFoundException('Comment not found.');
    return this.createReport({ commentId: id, reason: body.reason, reporterName: body.reporterName, reporterEmail: body.reporterEmail }, request);
  }

  @Post('reviews/:id/report')
  async reportReview(@Param('id') id: string, @Body() body: { reason?: string; reporterName?: string; reporterEmail?: string }, @Req() request: Request) {
    const review = await this.prisma.listingReview.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!review || review.status !== FeedbackStatus.APPROVED) throw new NotFoundException('Review not found.');
    return this.createReport({ reviewId: id, reason: body.reason, reporterName: body.reporterName, reporterEmail: body.reporterEmail }, request);
  }

  private async createReport(data: { commentId?: string; reviewId?: string; reason?: string; reporterName?: string; reporterEmail?: string }, request: Request) {
    const reason = String(data.reason || '').trim();
    if (reason.length < 5 || reason.length > 500) throw new BadRequestException('Please provide a reason between 5 and 500 characters.');
    const ipHash = this.ipHash(request);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.prisma.feedbackReport.count({ where: { reporterIpHash: ipHash, createdAt: { gte: since } } });
    if (recent >= 5) throw new BadRequestException('You have reached the report limit. Please try again later.');
    const report = await this.prisma.feedbackReport.create({
      data: {
        commentId: data.commentId || null, reviewId: data.reviewId || null, reason,
        reporterName: String(data.reporterName || '').trim().slice(0, 60) || null,
        reporterEmail: String(data.reporterEmail || '').trim().slice(0, 254) || null,
        reporterIpHash: ipHash,
      },
      select: { id: true, status: true, createdAt: true },
    });
    return { report, message: 'Thank you. Your report has been sent to the moderation team.' };
  }

  @Delete('admin/comments/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async deleteComment(@Param('id') id: string) {
    await this.prisma.listingComment.delete({ where: { id } });
    return { success: true, message: 'Comment deleted.' };
  }

  @Delete('admin/reviews/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async deleteReview(@Param('id') id: string) {
    await this.prisma.listingReview.delete({ where: { id } });
    return { success: true, message: 'Review deleted.' };
  }

  @Patch('admin/comments/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderateComment(@Param('id') id: string, @Body() body: { status?: FeedbackStatus }) {
    if (!Object.values(FeedbackStatus).includes(body.status as FeedbackStatus)) throw new BadRequestException('Choose a valid moderation status.');
    return this.prisma.listingComment.update({ where: { id }, data: { status: body.status } });
  }

  @Patch('admin/reviews/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async moderateReview(@Param('id') id: string, @Body() body: { status?: FeedbackStatus }) {
    if (!Object.values(FeedbackStatus).includes(body.status as FeedbackStatus)) throw new BadRequestException('Choose a valid moderation status.');
    return this.prisma.listingReview.update({ where: { id }, data: { status: body.status } });
  }

  @Patch('admin/reports/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async resolveReport(@Param('id') id: string, @Body() body: { status?: FeedbackReportStatus }) {
    if (!Object.values(FeedbackReportStatus).includes(body.status as FeedbackReportStatus)) throw new BadRequestException('Choose a valid report status.');
    return this.prisma.feedbackReport.update({ where: { id }, data: { status: body.status } });
  }
}
