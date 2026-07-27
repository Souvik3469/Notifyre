import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Project } from '@notifyre/database';
import type { MintWidgetTokenDto } from './dto/mint-widget-token.dto';

@Injectable()
export class WidgetService {
  constructor(private readonly jwtService: JwtService) {}

  mintToken(project: Project, dto: MintWidgetTokenDto) {
    const token = this.jwtService.sign({
      userId: dto.userId,
      projectId: project.id,
    });
    const decoded = this.jwtService.decode<{ exp: number }>(token);

    return { token, expiresAt: new Date(decoded.exp * 1000) };
  }
}
