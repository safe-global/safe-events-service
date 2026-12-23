import { Test, TestingModule } from '@nestjs/testing';
import { WebhookService } from './webhook.service';
import { Webhook } from './repositories/webhook.entity';
import { WebhookModule } from './webhook.module';
import { DatabaseModule } from '../../datasources/db/database.module';
import { ConfigModule } from '@nestjs/config';
import { configModuleOptions } from '../../config/environment';
import { WebhookRequestDto } from './dtos/webhook.dto';
import { DataSource, Repository } from 'typeorm';
import {
  WebhookAlreadyExists,
  WebhookDoesNotExist,
  WebhookUrlNotPublic,
} from './exceptions/webhook.exceptions';

describe('Webhook service', () => {
  let moduleRef: TestingModule;
  let webhookService: WebhookService;
  let dataSource: DataSource;
  let webhookRepository: Repository<Webhook>;
  const requestWebhook: WebhookRequestDto = {
    description: 'Awesome webhook',
    url: 'https://example.com/webhook',
    isActive: true,
    authorization: 'Bearer abc123secret',
    chains: [1, 137],
    addresses: [
      '0x0275FC2adfF11270F3EcC4D2F7Aa0a9784601Ca6',
      '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    ],
    events: [
      'SEND_CONFIRMATIONS',
      'SEND_TOKEN_TRANSFERS',
      'SEND_ETHER_TRANSFERS',
    ],
  };

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(configModuleOptions),
        WebhookModule,
        DatabaseModule,
      ],
    }).compile();

    webhookService = moduleRef.get<WebhookService>(WebhookService);
    dataSource = moduleRef.get<DataSource>(DataSource);
    webhookRepository = dataSource.getRepository(Webhook);
    await webhookRepository.clear();
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  describe('Create Get Update Delete webhook', () => {
    it('Should create a webhook correclty', async () => {
      const webhook = await webhookService.createWebhook(requestWebhook);
      expect(webhook).not.toBeNull();
      expect(webhook?.id).not.toBeNull();
      expect(webhook?.url).toBe(requestWebhook.url);
      expect(webhook?.chains).toEqual(requestWebhook.chains);
      expect(webhook?.events.sort()).toEqual(requestWebhook.events.sort());
      const createdWebhook = await Webhook.findOneBy({
        id: webhook?.id,
      });
      expect(createdWebhook).not.toBeNull();
      expect(createdWebhook?.id).toBe(webhook?.id);
      expect(createdWebhook?.url).toBe(requestWebhook.url);
      expect(createdWebhook?.sendTokenTransfers).toBe(true);
      expect(createdWebhook?.sendEtherTransfers).toBe(true);
      expect(createdWebhook?.sendConfirmations).toBe(true);
      expect(createdWebhook?.sendMultisigTxs).toBe(false);
      expect(createdWebhook?.sendDelegates).toBe(false);
      expect(createdWebhook?.sendModuleTransactions).toBe(false);
      expect(createdWebhook?.sendSafeCreations).toBe(false);
      expect(createdWebhook?.sendMessages).toBe(false);
      expect(createdWebhook?.sendReorgs).toBe(false);
      expect(createdWebhook?.sendSafeConfigUpdates).toBe(false);
    });
    it('Should raise a exception webhook already exists', async () => {
      const webhook = await webhookService.createWebhook(requestWebhook);
      expect(webhook).not.toBeNull();
      await expect(
        webhookService.createWebhook(requestWebhook),
      ).rejects.toThrow(
        new WebhookAlreadyExists(
          'Key (url)=(https://example.com/webhook) already exists.',
        ),
      );
    });
    it('Should return null if webhook does not exist', async () => {
      const webhook = await webhookService.getWebhook(
        '88888888-e757-4b74-a40f-8dca14553576',
      );
      expect(webhook).toBeNull();
    });
    it('Should return the public webhook', async () => {
      const createdWebhook = await webhookService.createWebhook(requestWebhook);
      const webhook = await webhookService.getWebhook(createdWebhook.id);
      expect(webhook).not.toBeNull();
      expect(webhook).not.toBeNull();
      expect(webhook?.id).toBe(createdWebhook.id);
      expect(webhook?.url).toBe(requestWebhook.url);
      expect(webhook?.chains).toEqual(requestWebhook.chains);
      expect(webhook?.events.sort()).toEqual(requestWebhook.events.sort());
    });
    it('Should list every webhook sorted by url', async () => {
      /**
       * getWebhooks returns active and inactive webhooks, sorted by url and
       * without their authorization.
       */
      expect(await webhookService.getWebhooks()).toEqual([]);
      const second = await webhookService.createWebhook({
        ...requestWebhook,
        url: 'https://example.com/webhook-b',
      });
      const first = await webhookService.createWebhook({
        ...requestWebhook,
        url: 'https://example.com/webhook-a',
        isActive: false,
      });

      const webhooks = await webhookService.getWebhooks();
      expect(webhooks.map((webhook) => webhook.id)).toEqual([
        first.id,
        second.id,
      ]);
      expect(webhooks[0].isActive).toBe(false);
      const { authorization, ...secondWithoutAuthorization } = second;
      expect(authorization).toBe(requestWebhook.authorization);
      expect(webhooks[1]).toStrictEqual(secondWithoutAuthorization);
    });
    it('Should raise exception during upodate if webhook does not exist', async () => {
      await expect(
        webhookService.updateWebhook(
          '88888888-e757-4b74-a40f-8dca14553576',
          requestWebhook,
        ),
      ).rejects.toThrow(new WebhookDoesNotExist());
    });
    it('Should update the existing webhook', async () => {
      const createdWebhook = await webhookService.createWebhook(requestWebhook);
      requestWebhook.description = 'Modified description';
      requestWebhook.chains = [5];
      const updatedWebhook = await webhookService.updateWebhook(
        createdWebhook.id,
        requestWebhook,
      );
      expect(updatedWebhook.id).toBe(createdWebhook.id);
      expect(updatedWebhook.chains).toEqual([5]);
      expect(updatedWebhook.description).toBe('Modified description');
      // Check if was stored in database
      const storedWebhook = await webhookRepository.findOne({
        where: { id: createdWebhook.id },
      });
      expect(storedWebhook).not.toBeNull();
      expect(storedWebhook?.id).toBe(createdWebhook.id);
      expect(storedWebhook?.chains).toEqual(['5']);
      expect(storedWebhook?.description).toBe('Modified description');
    });
    it('Should raise webhook does not exist during delete', async () => {
      await expect(
        webhookService.deleteWebhook('88888888-e757-4b74-a40f-8dca14553576'),
      ).rejects.toThrow(new WebhookDoesNotExist());
    });
    it('Should delete a webhook', async () => {
      const createdWebhook = await webhookService.createWebhook(requestWebhook);
      await webhookService.deleteWebhook(createdWebhook.id);

      const storedWebhook = await webhookRepository.findOne({
        where: { id: createdWebhook.id },
      });
      expect(storedWebhook).toBeNull();
    });
  });
  describe('Non public webhook urls', () => {
    it.each([
      'http://localhost:3000/webhook',
      'http://safe-transaction-service.default.svc.cluster.local/api',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/webhook',
    ])('Should not create a webhook for %s', async (url) => {
      // Nothing is stored when the url is rejected
      await expect(
        webhookService.createWebhook({ ...requestWebhook, url }),
      ).rejects.toThrow(new WebhookUrlNotPublic());
      expect(await webhookRepository.count()).toBe(0);
    });
    it('Should not update a webhook to a non public url', async () => {
      // The stored url is kept when the new one is rejected
      const createdWebhook = await webhookService.createWebhook(requestWebhook);
      await expect(
        webhookService.updateWebhook(createdWebhook.id, {
          ...requestWebhook,
          url: 'http://10.0.0.1/webhook',
        }),
      ).rejects.toThrow(new WebhookUrlNotPublic());
      const storedWebhook = await webhookRepository.findOneBy({
        id: createdWebhook.id,
      });
      expect(storedWebhook?.url).toBe(requestWebhook.url);
    });
  });
});
