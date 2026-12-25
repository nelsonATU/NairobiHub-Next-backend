import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersController } from './users.controller';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Module({ imports: [AuthModule, SubscriptionsModule], controllers: [UsersController], providers: [RolesGuard] })
export class UsersModule {}
