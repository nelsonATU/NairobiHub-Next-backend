import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersController } from './users.controller';
import { RolesGuard } from '../auth/guards/roles.guard';

@Module({ imports: [AuthModule], controllers: [UsersController], providers: [RolesGuard] })
export class UsersModule {}
