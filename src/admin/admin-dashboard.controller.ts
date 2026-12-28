import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('admin/dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class AdminDashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async overview() {
    const now = new Date();
    const [users, regularUsers, models, agencies, listings, activeListings, pendingListings, activeSubscriptions, payments, revenue, recentUsers, recentListings] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: UserRole.USER } }),
      this.prisma.user.count({ where: { role: UserRole.MODEL } }),
      this.prisma.agency.count(),
      this.prisma.listing.count(),
      this.prisma.listing.count({ where: { status: 'APPROVED', isPublished: true, subscriptions: { some: { status: 'ACTIVE', expiresAt: { gt: now } } } } }),
      this.prisma.listing.count({ where: { status: 'PENDING' } }),
      this.prisma.advertSubscription.count({ where: { status: 'ACTIVE', expiresAt: { gt: now } } }),
      this.prisma.advertPayment.count(),
      this.prisma.advertPayment.aggregate({ where: { status: 'SUCCESS', paidAt: { not: null } }, _sum: { amountKsh: true } }),
      this.prisma.user.findMany({ take: 6, orderBy: { createdAt: 'desc' }, select: { id: true, displayName: true, email: true, role: true, isActive: true, createdAt: true } }),
      this.prisma.listing.findMany({ take: 6, orderBy: { createdAt: 'desc' }, include: { owner: { select: { displayName: true, email: true } }, media: { take: 1, orderBy: { sortOrder: 'asc' } } } }),
    ]);
    return {
      metrics: { users, regularUsers, models, agencies, listings, activeListings, inactiveListings: Math.max(0, listings - activeListings), pendingListings, activeSubscriptions, payments, revenueKsh: revenue._sum.amountKsh || 0 },
      recentUsers,
      recentListings,
    };
  }


  @Get('analytics')
  async analytics() {
    const now = new Date();
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - 29);
    start.setUTCHours(0, 0, 0, 0);
    const [users, payments, listings, statusCounts] = await Promise.all([
      this.prisma.user.findMany({ where: { createdAt: { gte: start } }, select: { createdAt: true } }),
      this.prisma.advertPayment.findMany({ where: { status: 'SUCCESS', paidAt: { not: null, gte: start } }, select: { paidAt: true, amountKsh: true } }),
      this.prisma.listing.findMany({ where: { createdAt: { gte: start } }, select: { createdAt: true } }),
      this.prisma.listing.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const days = Array.from({ length: 30 }, (_, index) => {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + index);
      const key = day.toISOString().slice(0, 10);
      return { date: key, users: 0, listings: 0, revenueKsh: 0 };
    });
    const byDay = new Map(days.map((day) => [day.date, day]));
    for (const item of users) byDay.get(item.createdAt.toISOString().slice(0, 10))!.users += 1;
    for (const item of listings) byDay.get(item.createdAt.toISOString().slice(0, 10))!.listings += 1;
    for (const item of payments) if (item.paidAt) byDay.get(item.paidAt.toISOString().slice(0, 10))!.revenueKsh += item.amountKsh;
    return {
      period: { from: start.toISOString(), to: now.toISOString(), days: 30 },
      daily: days,
      listingStatuses: statusCounts.map((item) => ({ status: item.status, count: item._count._all })),
      totals: {
        newUsers: users.length,
        newListings: listings.length,
        collectedRevenueKsh: payments.reduce((sum, item) => sum + item.amountKsh, 0),
        successfulPayments: payments.length,
      },
      revenueSource: 'Successful AdvertPayment records with paidAt set; agency subscription payments are not represented in the current database schema.',
    };
  }

  @Get('listings')
  async listings() {
    return this.prisma.listing.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { id: true, displayName: true, email: true, phone: true } },
        agency: { select: { id: true, name: true, slug: true } },
        media: { take: 1, orderBy: { sortOrder: 'asc' } },
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1, include: { plan: { select: { name: true, priceKsh: true } }, payments: { orderBy: { createdAt: 'desc' }, take: 1 } } },
      },
    });
  }

  @Get('agencies')
  async agencies() {
    return this.prisma.agency.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { id: true, displayName: true, email: true, phone: true, isActive: true } },
        _count: { select: { listings: true, memberships: true } },
      },
    });
  }

  @Get('payments')
  async payments() {
    return this.prisma.advertPayment.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        subscription: {
          include: {
            plan: { select: { name: true } },
            listing: { select: { id: true, name: true, slug: true, owner: { select: { displayName: true, email: true } } } },
          },
        },
      },
    });
  }
}
