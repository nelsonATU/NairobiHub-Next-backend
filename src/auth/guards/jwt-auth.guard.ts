import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers.authorization as string | undefined;
    const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const cookieHeader = request.headers.cookie as string | undefined;
    const sessionCookie = cookieHeader?.split(';').map((part: string) => part.trim()).find((part: string) => part.startsWith('nh_session='));
    const cookieToken = sessionCookie ? decodeURIComponent(sessionCookie.slice('nh_session='.length)) : undefined;
    const token = bearer || cookieToken;
    if (!token) throw new UnauthorizedException('Authentication required');

    try {
      const payload = await this.jwt.verifyAsync(token);
      request.user = { id: payload.sub, email: payload.email, role: payload.role };
      return true;
    } catch {
      throw new UnauthorizedException('Session is invalid or has expired');
    }
  }
}
