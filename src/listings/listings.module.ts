import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ListingsController } from './listings.controller';

@Module({ imports: [PrismaModule], controllers: [ListingsController] })
export class ListingsModule {}
