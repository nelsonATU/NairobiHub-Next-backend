import { ConflictException, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, compare } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const publicUser = (user: any) => ({
  id: user.id,
  name: user.displayName,
  email: user.email,
  phone: user.phone,
  role: user.role,
  isActive: user.isActive,
});

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const passwordHash = await hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: { email, displayName: dto.name.trim(), phone: dto.phone?.trim() || null, passwordHash, role: 'USER' },
    });
    return this.issueSession(user);
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    return this.issueSession(user);
  }

  async getProfile(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    return publicUser(user);
  }

  async becomeModel(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    if (user.role === 'MODEL') return publicUser(user);
    if (user.role !== 'USER') throw new ForbiddenException('This account cannot be converted to a model account');
    const updated = await this.prisma.user.update({ where: { id }, data: { role: 'MODEL' } });
    return publicUser(updated);
  }

  async listUsers() {
    return this.prisma.user.findMany({
      select: { id: true, displayName: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async updateRole(id: string, role: 'USER' | 'MODEL' | 'AGENCY_ADMIN' | 'SUPER_ADMIN') {
    const user = await this.prisma.user.update({ where: { id }, data: { role } });
    return publicUser(user);
  }

  private async issueSession(user: any) {
    const token = await this.jwt.signAsync({ sub: user.id, email: user.email, role: user.role });
    return { user: publicUser(user), token };
  }
}
