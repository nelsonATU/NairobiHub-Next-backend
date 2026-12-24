import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateRoleDto } from './dto/update-role.dto';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly auth: AuthService) {}

  @Get()\n  @Roles(UserRole.SUPER_ADMIN)\n  listUsers() {\n    return this.auth.listUsers();\n  }\n\n  @Patch(':id/role')
  @Roles(UserRole.SUPER_ADMIN)
  updateRole(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.auth.updateRole(id, dto.role);
  }
}
