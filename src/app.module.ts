import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { LocationsModule } from './locations/locations.module';
import { ServicesModule } from './services/services.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { ListingsModule } from './listings/listings.module';
import { AgenciesModule } from './agencies/agencies.module';
import { AdminModule } from './admin/admin.module';
import { FeedbackModule } from './feedback/feedback.module';
import { TrendingModule } from './trending/trending.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, HealthModule, AuthModule, UsersModule, LocationsModule, ServicesModule, SubscriptionsModule, ListingsModule, AgenciesModule, AdminModule, FeedbackModule, TrendingModule],
})
export class AppModule {}
