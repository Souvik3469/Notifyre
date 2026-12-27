import { prisma } from '@notifyre/database';
import { TemplatesService } from './templates.service';
import {
  NotFoundError,
  DuplicateError,
  ConflictError,
} from '../../common/errors';
import type { CreateTemplateDto } from './dto/create-template.dto';

jest.mock('@notifyre/database', () => ({
  prisma: {
    template: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    notification: { count: jest.fn() },
  },
}));

function makeDto(
  overrides: Partial<CreateTemplateDto> = {},
): CreateTemplateDto {
  return { name: 'order-shipped', type: 'order.shipped', ...overrides };
}

describe('TemplatesService', () => {
  let service: TemplatesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TemplatesService();
  });

  describe('create', () => {
    it('rejects a name that already exists for this project', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tmpl_existing',
      });

      await expect(service.create('proj_1', makeDto())).rejects.toThrow(
        DuplicateError,
      );
      expect(prisma.template.create).not.toHaveBeenCalled();
    });

    it('turns a lost race on the (project, name) unique index into the same 409, not a 500', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.template.create as jest.Mock).mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );

      await expect(service.create('proj_1', makeDto())).rejects.toThrow(
        DuplicateError,
      );
    });

    it('flattens the nested email/inapp content into the Template row', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.template.create as jest.Mock).mockResolvedValue({
        id: 'tmpl_1',
        name: 'order-shipped',
        type: 'order.shipped',
        createdAt: new Date(),
      });

      await service.create(
        'proj_1',
        makeDto({
          email: { subject: 'Shipped!', html: '<p>Hi</p>', text: 'Hi' },
          inapp: {
            title: 'Shipped',
            body: 'On its way',
            actionUrl: 'https://x',
          },
        }),
      );

      expect(prisma.template.create).toHaveBeenCalledWith({
        data: {
          projectId: 'proj_1',
          name: 'order-shipped',
          type: 'order.shipped',
          emailSubject: 'Shipped!',
          emailHtml: '<p>Hi</p>',
          emailText: 'Hi',
          inappTitle: 'Shipped',
          inappBody: 'On its way',
          inappActionUrl: 'https://x',
        },
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundError when the template does not belong to this project', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.findOne('proj_1', 'tmpl_1')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('update', () => {
    it('only writes fields that were actually provided (partial update)', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue({
        id: 'tmpl_1',
      });
      (prisma.template.update as jest.Mock).mockResolvedValue({ id: 'tmpl_1' });

      await service.update('proj_1', 'tmpl_1', {
        email: { subject: 'New subject' },
      });

      expect(prisma.template.update).toHaveBeenCalledWith({
        where: { id: 'tmpl_1' },
        data: { emailSubject: 'New subject' },
      });
    });
  });

  describe('remove', () => {
    it('deletes a template that has never been used', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue({
        id: 'tmpl_1',
      });
      (prisma.notification.count as jest.Mock).mockResolvedValue(0);

      await service.remove('proj_1', 'tmpl_1');

      expect(prisma.template.delete).toHaveBeenCalledWith({
        where: { id: 'tmpl_1' },
      });
    });

    it('refuses to delete a template that has been used in notifications', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue({
        id: 'tmpl_1',
      });
      (prisma.notification.count as jest.Mock).mockResolvedValue(3);

      await expect(service.remove('proj_1', 'tmpl_1')).rejects.toThrow(
        ConflictError,
      );
      expect(prisma.template.delete).not.toHaveBeenCalled();
    });
  });
});
