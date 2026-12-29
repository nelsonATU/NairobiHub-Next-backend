import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards, Query, ForbiddenException, Headers, Logger } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { SubscriptionsService } from './subscriptions.service';

@Controller('subscriptions')
export class SubscriptionsController {
  private readonly logger = new Logger(SubscriptionsController.name);
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('plans')
  listPlans() { return this.subscriptions.listPlans(true); }

  @Get('agency-plans')
  listAgencyPlans() { return this.subscriptions.listAgencyPlans(); }

  @Get('admin/plans')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  listAllPlans() { return this.subscriptions.listPlans(false); }

  @Post('admin/plans')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  createPlan(@Body() body: any) { return this.subscriptions.createPlan(body); }

  @Patch('admin/plans/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  updatePlan(@Param('id') id: string, @Body() body: any) { return this.subscriptions.updatePlan(id, body); }


  @Get('admin/mpesa-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  getMpesaSettings() { return this.subscriptions.getMpesaSettings(); }

  @Put('admin/mpesa-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  saveMpesaSettings(@Body() body: any) { return this.subscriptions.saveMpesaSettings(body); }


  @Post('agency-checkout')
  @UseGuards(JwtAuthGuard)
  agencyCheckout(@CurrentUser() user: { id: string }, @Body() body: any) {
    return this.subscriptions.agencyCheckout(user.id, body);
  }

  @Get('agency/mine')
  @UseGuards(JwtAuthGuard)
  getMyAgencySubscription(@CurrentUser() user: { id: string }) {
    return this.subscriptions.getMyAgencySubscription(user.id);
  }

  @Get('agency/payments/:paymentId/status')
  @UseGuards(JwtAuthGuard)
  getAgencyPaymentStatus(@CurrentUser() user: { id: string }, @Param('paymentId') paymentId: string) {
    return this.subscriptions.getAgencyPaymentStatus(user.id, paymentId);
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  checkout(@CurrentUser() user: { id: string }, @Body() body: any) {
    return this.subscriptions.checkout(user.id, body);
  }

  @Post('mpesa/callback/:token')
  async mpesaCallback(@Param('token') token: string, @Body() body: any) {
    const checkoutId = body?.Body?.stkCallback?.CheckoutRequestID || 'missing';
    this.logger.log(`M-Pesa callback received; checkoutRequestId=${checkoutId}`);
    try {
      const result = await this.subscriptions.handleMpesaCallback(token, body);
      this.logger.log(`M-Pesa callback processed; checkoutRequestId=${checkoutId}; resultCode=${body?.Body?.stkCallback?.ResultCode ?? 'missing'}`);
      return result;
    } catch (error: any) {
      this.logger.error(`M-Pesa callback rejected; checkoutRequestId=${checkoutId}; reason=${error?.message || 'unknown error'}`);
      throw error;
    }
  }

  @Get('cron/expire')
  async expire(@Headers('authorization') authorization: string) {
    const secret = process.env.CRON_SECRET || process.env.SUBSCRIPTION_CRON_SECRET;
    if (!secret || authorization !== `Bearer ${secret}`) {
      throw new ForbiddenException('Invalid cron token.');
    }
    return { expiredSubscriptions: await this.subscriptions.expireDueSubscriptions() };
  }
}
