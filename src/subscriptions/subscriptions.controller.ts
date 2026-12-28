import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards, Query, ForbiddenException, Headers } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { SubscriptionsService } from './subscriptions.service';

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('plans')
  listPlans() { return this.subscriptions.listPlans(true); }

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

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  checkout(@CurrentUser() user: { id: string }, @Body() body: any) {
    return this.subscriptions.checkout(user.id, body);
  }

  @Post('mpesa/callback/:token')
  mpesaCallback(@Param('token') token: string, @Body() body: any) {
    return this.subscriptions.handleMpesaCallback(token, body);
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
