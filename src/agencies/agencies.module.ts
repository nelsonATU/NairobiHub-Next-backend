import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AgenciesController } from './agencies.controller';

@Module({ imports: [AuthModule], controllers: [AgenciesController] })
export class AgenciesModule {}
