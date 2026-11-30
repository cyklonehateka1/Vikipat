import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntitySubscriberInterface, IsNull, Repository, UpdateEvent } from 'typeorm';
import { MaterialItem } from './entities';
import { MailService } from './mail.service';

class MaterialStockSubscriber implements EntitySubscriberInterface<MaterialItem> {
  constructor(private onChange: (id: string) => void) {}
  listenTo() { return MaterialItem; }
  afterUpdate(event: UpdateEvent<MaterialItem>) {
    const now = event.entity as MaterialItem | undefined;
    const before = event.databaseEntity;
    if (!now?.id || !before) return;
    if (now.stockQuantity !== before.stockQuantity || now.lowStockThreshold !== before.lowStockThreshold) this.onChange(now.id);
  }
}

/** Emails the owner once when a material reaches its low-stock level, and again only after it has been restocked. */
@Injectable()
export class LowStockService implements OnModuleInit {
  private readonly logger = new Logger(LowStockService.name);
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectRepository(MaterialItem) private items: Repository<MaterialItem>,
    private mail: MailService,
  ) {}

  onModuleInit() {
    this.dataSource.subscribers.push(new MaterialStockSubscriber((id) => this.schedule(id)));
  }

  // Waits a moment so the change that triggered it has been committed before the stock is read again.
  private schedule(id: string) {
    setTimeout(() => this.check(id).catch((error) => this.logger.warn(`Low stock check failed: ${error instanceof Error ? error.message : error}`)), 1500).unref();
  }

  async check(id: string): Promise<boolean> {
    const item = await this.items.findOneBy({ id });
    if (!item) return false;
    const low = item.stockQuantity <= item.lowStockThreshold;
    if (!low) {
      if (item.lowStockNotifiedAt) await this.items.update({ id }, { lowStockNotifiedAt: null });
      return false;
    }
    if (item.lowStockNotifiedAt) return false;
    const claimed = await this.items.update({ id, lowStockNotifiedAt: IsNull() }, { lowStockNotifiedAt: new Date() });
    if (!claimed.affected) return false;
    try {
      await this.mail.send({
        to: process.env.ADMIN_EMAIL || 'hello@vikipat.com',
        subject: `Low stock: ${item.name}`,
        text: `${item.name} is down to ${item.stockQuantity} ${item.unit}, at or below its alert level of ${item.lowStockThreshold} ${item.unit}. Order more before it runs out.`,
        idempotencyKey: `low-stock-${item.id}-${Date.now()}`,
      });
      return true;
    } catch (error) {
      await this.items.update({ id }, { lowStockNotifiedAt: null });
      this.logger.warn(`Low stock email for ${item.name} failed: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  // Catches changes that skipped the update hook, and retries emails that failed.
  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'low-stock-sweep' })
  async sweep() {
    const all = await this.items.find();
    for (const item of all) {
      const low = item.stockQuantity <= item.lowStockThreshold;
      if (low !== Boolean(item.lowStockNotifiedAt)) await this.check(item.id);
    }
  }
}
