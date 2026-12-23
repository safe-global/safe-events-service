import { Test, TestingModule } from '@nestjs/testing';
import { WebhookService } from './webhook.service';
import { WebhooksController } from './webhook.controller';
import { WebhookPublicDto, WebhookRequestDto } from './dtos/webhook.dto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../../app.module';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import { Webhook } from './repositories/webhook.entity';
import { ConfigService } from '@nestjs/config';

describe('WebhooksController', () => {
  let app: INestApplication;
  let webhookRepository: Repository<Webhook>;
  let admin_webhook_auth_key: string;

  const mockWebhookService = {
    createWebhook: jest.fn(),
    updateWebhook: jest.fn(),
    getWebhook: jest.fn(),
    getWebhooks: jest.fn(),
    deleteWebhook: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    const dataSource = moduleFixture.get<DataSource>(DataSource);
    webhookRepository = dataSource.getRepository(Webhook);
    const configService = moduleFixture.get<ConfigService>(ConfigService);
    admin_webhook_auth_key =
      configService.getOrThrow<string>('ADMIN_WEBHOOK_AUTH');
    expect(admin_webhook_auth_key).not.toEqual('');
  });

  beforeEach(async () => {
    await webhookRepository.clear();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const mockRequestDto: WebhookRequestDto = {
    description: 'Test Webhook',
    url: 'https://example.com/hook',
    isActive: true,
    authorization: 'Bearer token',
    chains: [1, 2],
    addresses: ['0x0275FC2adfF11270F3EcC4D2F7Aa0a9784601Ca6'],
    events: ['SEND_CONFIRMATIONS'],
  };

  const mockPublicDto: WebhookPublicDto = {
    ...mockRequestDto,
    id: '88888888-e757-4b74-a40f-8dca14553576',
  };

  describe('Test webhook controller (unit)', () => {
    let controller: WebhooksController;

    beforeEach(() => {
      controller = new WebhooksController(
        mockWebhookService as unknown as WebhookService,
      );
    });

    it('Should create a webhook and return WebhookPublicDto', async () => {
      mockWebhookService.createWebhook.mockResolvedValue(mockPublicDto);

      const result = await controller.createWebhook(mockRequestDto);
      expect(result).toEqual(mockPublicDto);
      expect(mockWebhookService.createWebhook).toHaveBeenCalledWith(
        mockRequestDto,
      );
    });

    it('Should get a webhook and return WebhookPublicDto', async () => {
      mockWebhookService.getWebhook.mockResolvedValue(mockPublicDto);

      const result = await controller.getWebhookByUuid(mockPublicDto.id);
      expect(result).toEqual(mockPublicDto);
      expect(mockWebhookService.getWebhook).toHaveBeenCalledWith(
        mockPublicDto.id,
      );
    });

    it('Should list the webhooks', async () => {
      /** The controller returns what the service lists. */
      mockWebhookService.getWebhooks.mockResolvedValue([mockPublicDto]);

      const result = await controller.getWebhooks();
      expect(result).toEqual([mockPublicDto]);
      expect(mockWebhookService.getWebhooks).toHaveBeenCalledWith();
    });

    it('Should update a webhook and return WebhookPublicDto', async () => {
      mockWebhookService.updateWebhook.mockResolvedValue(mockPublicDto);

      const result = await controller.updateWebhook(
        mockPublicDto.id,
        mockRequestDto,
      );
      expect(result).toEqual(mockPublicDto);
      expect(mockWebhookService.updateWebhook).toHaveBeenCalledWith(
        mockPublicDto.id,
        mockRequestDto,
      );
    });

    it('Should call delete webhook', async () => {
      mockWebhookService.deleteWebhook.mockResolvedValue(mockPublicDto);

      const result = await controller.deleteWebhook(mockPublicDto.id);
      expect(result).toBeUndefined();
      expect(mockWebhookService.deleteWebhook).toHaveBeenCalledWith(
        mockPublicDto.id,
      );
    });
  });
  describe('Test E2E webhooks endpoints', () => {
    it('POST /webhooks — should return 403', async () => {
      await request(app.getHttpServer())
        .post('/webhooks')
        .send(mockRequestDto)
        .expect(403);
    });

    it('POST /webhooks — should create a webhook', async () => {
      const res = await request(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(mockRequestDto)
        .expect(201);

      expect(res.body).toHaveProperty('id');
      expect(res.body.description).toBe(mockRequestDto.description);
      expect(res.body.url).toBe(mockRequestDto.url);
      expect(res.body.chains).toEqual(mockRequestDto.chains);
      expect(res.body.events.sort()).toEqual(mockRequestDto.events.sort());
    });

    it.each([
      'ftp://example.com/hook',
      'example.com/hook',
      'http://localhost:3000/hook',
      'http://webhook-receiver:8080/hook',
      'http://safe-transaction-service.default.svc.cluster.local/hook',
      'http://169.254.169.254/latest/meta-data/',
    ])('POST /webhooks — should reject %s', async (url) => {
      // Scheme errors come from the DTO, host errors from the service
      await request(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send({ ...mockRequestDto, url })
        .expect(400);
      expect(await webhookRepository.count()).toBe(0);
    });

    it('PUT /webhooks/:id — should return 403', async () => {
      await request(app.getHttpServer())
        .put(`/webhooks/${mockPublicDto.id}`)
        .send(mockRequestDto)
        .expect(403);
    });

    it('PUT /webhooks/:id — should return 404', async () => {
      await request(app.getHttpServer())
        .put(`/webhooks/${mockPublicDto.id}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(mockRequestDto)
        .expect(404);
    });

    it('PUT /webhooks/:id — should update the webhook', async () => {
      let res = await request(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(mockRequestDto)
        .expect(201);

      expect(res.body.events).toStrictEqual(['SEND_CONFIRMATIONS']);

      const publicId = res.body.id;
      const updated = {
        ...mockRequestDto,
        description: 'Updated E2E Webhook',
        events: ['SEND_MULTISIG_TXS'],
      };

      res = await request(app.getHttpServer())
        .put(`/webhooks/${publicId}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(updated)
        .expect(200);

      expect(res.body.description).toBe('Updated E2E Webhook');
      expect(res.body.events).toStrictEqual(['SEND_MULTISIG_TXS']);
      expect(res.body.id).toBe(publicId);
    });

    it('GET /webhooks — should return 403', async () => {
      /** Listing webhooks needs the admin webhook auth. */
      await request(app.getHttpServer()).get('/webhooks').expect(403);
      await request(app.getHttpServer())
        .get('/webhooks')
        .set('Authorization', 'Basic other-wrong-token')
        .expect(403);
    });

    it('GET /webhooks — should list every webhook sorted by url', async () => {
      /**
       * Inactive webhooks are listed too, the list is sorted by url and no
       * item has the authorization.
       */
      await request(app.getHttpServer())
        .get('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(200)
        .expect([]);

      for (const [url, isActive] of [
        ['https://example.com/hook-b', true],
        ['https://example.com/hook-a', false],
      ] as const) {
        await request(app.getHttpServer())
          .post('/webhooks')
          .set('Authorization', `Basic ${admin_webhook_auth_key}`)
          .send({ ...mockRequestDto, url, isActive })
          .expect(201);
      }

      const res = await request(app.getHttpServer())
        .get('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(200);

      expect(
        res.body.map((webhook: WebhookPublicDto) => [
          webhook.url,
          webhook.isActive,
        ]),
      ).toEqual([
        ['https://example.com/hook-a', false],
        ['https://example.com/hook-b', true],
      ]);
      for (const webhook of res.body) {
        expect(webhook).not.toHaveProperty('authorization');
      }
    });

    it('GET /webhooks/:id — should return 403', async () => {
      await request(app.getHttpServer())
        .get(`/webhooks/${mockPublicDto.id}`)
        .set('Authorization', 'Basic other-wrong-token')
        .expect(403);
    });

    it('GET /webhooks/:id — should return 404', async () => {
      await request(app.getHttpServer())
        .get(`/webhooks/${mockPublicDto.id}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(404);
    });

    it('GET /webhooks/:id — should retrieve the webhook', async () => {
      let res = await request(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(mockRequestDto)
        .expect(201);
      const publicId = res.body.id;

      res = await request(app.getHttpServer())
        .get(`/webhooks/${publicId}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(200);

      expect(res.body.id).toBe(publicId);
      expect(res.body.description).toBe('Test Webhook');
    });

    it('DELETE /webhooks/:id — should return 403', async () => {
      await request(app.getHttpServer())
        .delete(`/webhooks/${mockPublicDto.id}`)
        .expect(403);
    });

    it('DELETE /webhooks/:id — should return 404', async () => {
      await request(app.getHttpServer())
        .delete(`/webhooks/${mockPublicDto.id}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(404);
    });

    it('DELETE /webhooks/:id — should delete the webhook', async () => {
      let res = await request(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .send(mockRequestDto)
        .expect(201);
      const publicId = res.body.id;

      res = await request(app.getHttpServer())
        .get(`/webhooks/${publicId}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/webhooks/${publicId}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(204);

      res = await request(app.getHttpServer())
        .get(`/webhooks/${publicId}`)
        .set('Authorization', `Basic ${admin_webhook_auth_key}`)
        .expect(404);
    });
  });
});
