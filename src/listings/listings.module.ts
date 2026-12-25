import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ListingsController } from './listings.controller';

@Module({ imports: [PrismaModule, AuthModule], controllers: [ListingsController], providers: [RolesGuard] })
export class ListingsModule {}
