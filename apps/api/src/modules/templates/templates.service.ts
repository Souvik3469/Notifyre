import { Injectable } from '@nestjs/common';
import { prisma, type Template } from '@notifyre/database';
import {
  NotFoundError,
  DuplicateError,
  ConflictError,
} from '../../common/errors';
import { isUniqueViolation } from '../../common/prisma-errors';
import type { CreateTemplateDto } from './dto/create-template.dto';
import type { UpdateTemplateDto } from './dto/update-template.dto';

@Injectable()
export class TemplatesService {
  async create(projectId: string, dto: CreateTemplateDto) {
    const existing = await prisma.template.findUnique({
      where: { projectId_name: { projectId, name: dto.name } },
    });
    if (existing) {
      throw new DuplicateError(
        `Template "${dto.name}" already exists for this project`,
      );
    }

    let template: Template;
    try {
      template = await prisma.template.create({
        data: {
          projectId,
          name: dto.name,
          type: dto.type,
          emailSubject: dto.email?.subject,
          emailHtml: dto.email?.html,
          emailText: dto.email?.text,
          inappTitle: dto.inapp?.title,
          inappBody: dto.inapp?.body,
          inappActionUrl: dto.inapp?.actionUrl,
        },
      });
    } catch (err) {
      // Two creates with one name can both pass the check above; the unique index on
      // (projectId, name) refuses the second. Give it the same 409 the check would have.
      if (isUniqueViolation(err)) {
        throw new DuplicateError(
          `Template "${dto.name}" already exists for this project`,
        );
      }
      throw err;
    }

    return {
      id: template.id,
      name: template.name,
      type: template.type,
      createdAt: template.createdAt,
    };
  }

  async findAll(projectId: string) {
    return prisma.template.findMany({
      where: { projectId },
      select: {
        id: true,
        name: true,
        type: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(projectId: string, templateId: string) {
    const template = await prisma.template.findFirst({
      where: { id: templateId, projectId },
    });
    if (!template) throw new NotFoundError('Template');
    return template;
  }

  async update(projectId: string, templateId: string, dto: UpdateTemplateDto) {
    await this.findOne(projectId, templateId); // ensures it exists and belongs to this project

    return prisma.template.update({
      where: { id: templateId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.email?.subject !== undefined
          ? { emailSubject: dto.email.subject }
          : {}),
        ...(dto.email?.html !== undefined ? { emailHtml: dto.email.html } : {}),
        ...(dto.email?.text !== undefined ? { emailText: dto.email.text } : {}),
        ...(dto.inapp?.title !== undefined
          ? { inappTitle: dto.inapp.title }
          : {}),
        ...(dto.inapp?.body !== undefined ? { inappBody: dto.inapp.body } : {}),
        ...(dto.inapp?.actionUrl !== undefined
          ? { inappActionUrl: dto.inapp.actionUrl }
          : {}),
      },
    });
  }

  async remove(projectId: string, templateId: string) {
    await this.findOne(projectId, templateId);

    const usageCount = await prisma.notification.count({
      where: { templateId },
    });
    if (usageCount > 0) {
      throw new ConflictError(
        'Template has been used in notifications and cannot be deleted',
      );
    }

    await prisma.template.delete({ where: { id: templateId } });
  }
}
