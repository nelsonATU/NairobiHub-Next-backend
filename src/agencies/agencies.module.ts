import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AgenciesController } from './agencies.controller';

@Module({
  imports: [PrismaModule],
  controllers: [AgenciesController],
})
export class AgenciesModule {}
