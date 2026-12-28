import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AgenciesController } from './agencies.controller';
import { AgencyListingsController } from './agency-listings.controller';

@Module({
  imports: [AuthModule],
  controllers: [AgenciesController, AgencyListingsController],
})
export class AgenciesModule {}
