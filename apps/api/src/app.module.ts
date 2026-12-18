import { CommerceIntegrity1720000010000 } from './migrations/1720000010000-CommerceIntegrity';
import { CustomerPhoneIdentity1720000011000 } from './migrations/1720000011000-CustomerPhoneIdentity';
import { MaterialSizeLimits1720000012000 } from './migrations/1720000012000-MaterialSizeLimits';
import { MaterialItemRoll1720000018000 } from './migrations/1720000018000-MaterialItemRoll';
import { TolerancePercent1720000019000 } from './migrations/1720000019000-TolerancePercent';
import { MaterialPhysicalCount1720000020000 } from './migrations/1720000020000-MaterialPhysicalCount';
import { OfflineSync1720000021000 } from './migrations/1720000021000-OfflineSync';
import { CustomerLockedFields1720000022000 } from './migrations/1720000022000-CustomerLockedFields';
import { Departments1720000023000 } from './migrations/1720000023000-Departments';
import { StaffDepartments1720000024000 } from './migrations/1720000024000-StaffDepartments';
import { JobDepartmentsAndApproval1720000025000 } from './migrations/1720000025000-JobDepartmentsAndApproval';
import { MaterialRolls1720000026000 } from './migrations/1720000026000-MaterialRolls';
import { RollStock1720000027000 } from './migrations/1720000027000-RollStock';
import { WholeCediAmounts1720000013000 } from './migrations/1720000013000-WholeCediAmounts';
import { ProductPriceDecimals1720000014000 } from './migrations/1720000014000-ProductPriceDecimals';
import { ReleaseOverrides1720000015000 } from './migrations/1720000015000-ReleaseOverrides';
import { MaterialItems1720000016000 } from './migrations/1720000016000-MaterialItems';
import { MomoIncluded1720000037000 } from './migrations/1720000037000-MomoIncluded';
import { FlexyBillsAtRoll1720000038000 } from './migrations/1720000038000-FlexyBillsAtRoll';
import { AllRollsBillAtRoll1720000039000 } from './migrations/1720000039000-AllRollsBillAtRoll';
import { ExactFlexyPvcWidths1720000040000 } from './migrations/1720000040000-ExactFlexyPvcWidths';
import { MaterialCategory1720000041000 } from './migrations/1720000041000-MaterialCategory';
import { SecretarialServices1720000042000 } from './migrations/1720000042000-SecretarialServices';
import { PayLater1720000043000 } from './migrations/1720000043000-PayLater';
import { StaffMenuAccess1720000044000 } from './migrations/1720000044000-StaffMenuAccess';
import { ConsumptionEnteredUnit1720000045000 } from './migrations/1720000045000-ConsumptionEnteredUnit';
import { RollFitChoice1720000036000 } from './migrations/1720000036000-RollFitChoice';
import { MaterialCosting1720000035000 } from './migrations/1720000035000-MaterialCosting';
import { JobStagePlan1720000034000 } from './migrations/1720000034000-JobStagePlan';
import { MaterialConsumption1720000017000 } from './migrations/1720000017000-MaterialConsumption';
import { CommerceController, CommerceService } from './commerce.service';
import { UniqueProductionOrderItem1720000005000 } from './migrations/1720000005000-UniqueProductionOrderItem';
import { MultiItemOrders1720000006000 } from './migrations/1720000006000-MultiItemOrders';
import { OrderLookupIndices1720000007000 } from './migrations/1720000007000-OrderLookupIndices';
import { PricingRuleCopyFields1720000008000 } from './migrations/1720000008000-PricingRuleCopyFields';
import { CustomersPeopleAndRefunds1720000009000 } from './migrations/1720000009000-CustomersPeopleAndRefunds';
import { StaffAccessSchema1720000004000 } from './migrations/1720000004000-StaffAccessSchema';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';
import { FinanceVisibilityController } from './finance-visibility.controller';
import { FinanceVisibilityService } from './finance-visibility.service';
import { Module } from '@nestjs/common';
import './env';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminService } from './admin.service';
import { AuthService } from './auth.service';
import { AdminController, AuthController, CatalogController, HealthController, MaterialController, QuoteController } from './controllers';
import { MaterialService } from './material.service';
import { OwnerDigestService } from './owner-digest.service';
import { LowStockService } from './low-stock.service';
import { FinishingService } from './finishing.service';
import { DtfService } from './dtf.service';
import { SecretarialPricingService } from './secretarial.service';
import { ExpenseService } from './expense.service';
import { SmsService } from './sms.service';
import { ReceiptService } from './receipt.service';
import { SmsSetting1720000031000 } from './migrations/1720000031000-SmsSetting';
import { UuidDefaults1720000032000 } from './migrations/1720000032000-UuidDefaults';
import { MaterialPurchases1720000033000 } from './migrations/1720000033000-MaterialPurchases';
import { ExpenseController } from './expense.controller';
import { Expenses1720000030000 } from './migrations/1720000030000-Expenses';
import { PullUpService } from './pullup.service';
import { FinishingController } from './finishing.controller';
import { FinishingAffiliatePullUp1720000029000 } from './migrations/1720000029000-FinishingAffiliatePullUp';
import { LowStockNotice1720000028000 } from './migrations/1720000028000-LowStockNotice';
import { AdminOrderController, CustomerOrderController } from './order.controller';
import { NotificationService } from './notification.service';
import { OrderService } from './order.service';
import { AdminPaymentController, PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { CustomerService } from './customer.service';
import { MailService } from './mail.service';
import { StorageService } from './storage.service';
import { OrderRevision, MaterialPurchase, OrderRefund, BusinessPolicy, AttendanceRecord, AuditLog, Customer, Department, Employee, Estimate, MaterialConsumption, MaterialItem, MaterialRoll, MaterialPhysicalCount, MaterialStockActivity, NotificationOutbox, Order, OrderItem, OrderStatusHistory, OrderTrackingOtp, PasswordResetToken, PaymentTransaction, PayrollRun, Payslip, PricingRuleDraft, Product, ProductionJob, ProductionJobActivity, QuoteRequest, ReleaseOverride, ServicePriceRule, ServicePriceRuleVersion, StockActivity, StoreSettings, SyncedCommand, User, FinishingOption, PullUpPrice, Expense, ExpenseRevision, SecretarialService } from './entities';
import { PricingAdminController } from './pricing-admin.controller';
import { AnalyticsController, CustomerController, PeopleController } from './people.controller';
import { PeopleService } from './people.service';
import { AnalyticsService } from './analytics.service';
import { PricingAdminService } from './pricing-admin.service';
import { InitialPlatformSchema1720000000000 } from './migrations/1720000000000-InitialPlatformSchema';
import { PaymentCheckoutSchema1720000001000 } from './migrations/1720000001000-PaymentCheckoutSchema';
import { OperationsJobsSchema1720000002000 } from './migrations/1720000002000-OperationsJobsSchema';
import { ProductionJobActivitySchema1720000003000 } from './migrations/1720000003000-ProductionJobActivitySchema';
import { AccessGuard, AdminOnlyGuard, OperationsGuard, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

const entities = [OrderRevision, MaterialPurchase, Expense, ExpenseRevision, FinishingOption, PullUpPrice, OrderRefund, BusinessPolicy,User, Product, StockActivity, StoreSettings, AuditLog, QuoteRequest, ServicePriceRule, ServicePriceRuleVersion, PricingRuleDraft, Estimate, Customer, Order, OrderItem, ProductionJob, ProductionJobActivity, OrderStatusHistory, OrderTrackingOtp, PaymentTransaction, NotificationOutbox, Employee, AttendanceRecord, PayrollRun, Payslip, PasswordResetToken, ReleaseOverride, MaterialItem, MaterialRoll, MaterialStockActivity, MaterialConsumption, MaterialPhysicalCount, Department, SyncedCommand, SecretarialService];
const database = process.env.DATABASE_DRIVER === 'sqlite'
  ? {
      type: 'sqlite' as const,
      database: process.env.DATABASE_PATH || 'apps/api/vikipat.sqlite',
      entities,
      synchronize: true,
    }
  : {
      type: 'postgres' as const,
      host: process.env.POSTGRES_HOST || 'localhost',
      port: Number(process.env.POSTGRES_PORT || 5432),
      username: process.env.POSTGRES_USER || 'vikipat',
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB || 'vikipat',
      ssl: process.env.POSTGRES_SSL === 'true' ? { rejectUnauthorized: true } : false,
      entities,
      synchronize: false,
      migrations: [InitialPlatformSchema1720000000000, PaymentCheckoutSchema1720000001000, OperationsJobsSchema1720000002000, ProductionJobActivitySchema1720000003000, StaffAccessSchema1720000004000, UniqueProductionOrderItem1720000005000, MultiItemOrders1720000006000, OrderLookupIndices1720000007000, PricingRuleCopyFields1720000008000, CustomersPeopleAndRefunds1720000009000, CommerceIntegrity1720000010000, CustomerPhoneIdentity1720000011000, MaterialSizeLimits1720000012000, WholeCediAmounts1720000013000, ProductPriceDecimals1720000014000, ReleaseOverrides1720000015000, MaterialItems1720000016000, MaterialConsumption1720000017000, MaterialItemRoll1720000018000, TolerancePercent1720000019000, MaterialPhysicalCount1720000020000, OfflineSync1720000021000, CustomerLockedFields1720000022000, Departments1720000023000, StaffDepartments1720000024000, JobDepartmentsAndApproval1720000025000, MaterialRolls1720000026000, RollStock1720000027000, LowStockNotice1720000028000, FinishingAffiliatePullUp1720000029000, Expenses1720000030000, SmsSetting1720000031000, UuidDefaults1720000032000, MaterialPurchases1720000033000, JobStagePlan1720000034000, MaterialCosting1720000035000, RollFitChoice1720000036000, MomoIncluded1720000037000, FlexyBillsAtRoll1720000038000, AllRollsBillAtRoll1720000039000, ExactFlexyPvcWidths1720000040000, MaterialCategory1720000041000, SecretarialServices1720000042000, PayLater1720000043000, StaffMenuAccess1720000044000, ConsumptionEnteredUnit1720000045000],
      migrationsRun: true,
    };

@Module({
  imports: [
    TypeOrmModule.forRoot(database),
    TypeOrmModule.forFeature(entities),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET || 'dev-only-change-this-64-character-secret-before-production-2026',
      signOptions: { issuer: 'vikipat-api', audience: 'vikipat-admin' },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),
  ],
  controllers: [CommerceController,StaffController, FinanceVisibilityController, AuthController, AdminController, CatalogController, HealthController, QuoteController, CustomerOrderController, AdminOrderController, PricingAdminController, FinishingController, ExpenseController, PaymentController, AdminPaymentController, PeopleController, AnalyticsController, CustomerController, MaterialController],
  providers: [CommerceService,
    StaffService,
    FinanceVisibilityService,
    AdminOnlyGuard,
    AccessGuard,
    OperationsGuard,
    AuthService,
    AdminService,
    MaterialService,
    OrderService,
    NotificationService,
    PaymentService,
    PricingAdminService,
    PaymentReconciliationService,
    OwnerDigestService,
    LowStockService,
    FinishingService,
    DtfService,
    SecretarialPricingService,
    PullUpService,
    ExpenseService,
    SmsService,
    ReceiptService,
    PeopleService,
    AnalyticsService,
    CustomerService,
    MailService,
    StorageService,
    AuthGuard,
    PasswordChangedGuard,
    CsrfGuard,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
