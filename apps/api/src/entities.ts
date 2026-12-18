import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
@Entity('users') export class User { @PrimaryGeneratedColumn('uuid') id!:string; @Column({unique:true}) email!:string; @Column() passwordHash!:string; @Column({default:true}) mustChangePassword!:boolean; @Column({default:'Admin'}) name!:string; @Column({default:'admin'}) role!:string; @Column({default:0}) tokenVersion!:number; @Column({default:true}) isActive!:boolean; @Column({type:'varchar',nullable:true}) departmentId!:string|null; @Column({default:true}) strict!:boolean; @Column({type:'integer',nullable:true}) financeWindowDays!:number|null; @Column({type:'text',default:'{}'}) access!:string; @CreateDateColumn() createdAt!:Date; @UpdateDateColumn() updatedAt!:Date; }
@Entity('products') export class Product { @PrimaryGeneratedColumn('uuid') id!:string; @Column() name!:string; @Column() category!:string; @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) price!:number; /* cedis, 2 decimal places */ @Column({default:'item'}) unit!:string; @Column({default:''}) description!:string; @Column({default:''}) image!:string; @Column('integer',{default:0}) stock!:number; @Column({default:'Active'}) status!:'Active'|'Draft'; @Column({default:false}) featured!:boolean; @Column('decimal',{precision:5,scale:2,default:98,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) tolerancePercent!:number; @Column('integer',{default:1}) version!:number; @CreateDateColumn() createdAt!:Date; @UpdateDateColumn() updatedAt!:Date; }
@Entity('stock_activity') export class StockActivity { @PrimaryGeneratedColumn('uuid') id!:string; @Column() productId!:string; @Column() productName!:string; @Column('integer') previousStock!:number; @Column('integer') newStock!:number; @Column() reason!:string; @Column() actorEmail!:string; @CreateDateColumn() createdAt!:Date; }
@Entity('store_settings') export class StoreSettings { @PrimaryGeneratedColumn('uuid') id!:string; @Column({default:'Vikipat'}) businessName!:string; @Column({default:'024 236 6523'}) phone!:string; @Column({default:'Mallam–Gbawe Road, opposite Zen Filling Station, Accra'}) location!:string; @Column({default:'GHS'}) currency!:string; @Column({default:'Printing press and branding solutions for businesses, events and everyday people.'}) description!:string; @Column({default:false}) whatsappNotificationsEnabled!:boolean; @Column({default:true}) smsNotificationsEnabled!:boolean; @Column({default:'233555110844'}) whatsappBusinessNumber!:string; @UpdateDateColumn() updatedAt!:Date; }
@Entity('departments') export class Department { @PrimaryGeneratedColumn('uuid') id!:string; @Column({unique:true}) code!:string; @Column() name!:string; @CreateDateColumn() createdAt!:Date; @UpdateDateColumn() updatedAt!:Date; }
@Entity('audit_log') export class AuditLog { @PrimaryGeneratedColumn('uuid') id!:string; @Column() action!:string; @Column() entity!:string; @Column({default:''}) entityId!:string; @Column() actorEmail!:string; @Column({type:'text',default:'{}'}) details!:string; @CreateDateColumn() createdAt!:Date; }
@Entity('quote_requests') export class QuoteRequest { @PrimaryGeneratedColumn('uuid') id!:string; @Column() name!:string; @Column({default:''}) company!:string; @Column() phone!:string; @Column({default:''}) email!:string; @Column() need!:string; @Column() quantity!:string; @Column({default:''}) size!:string; @Column({default:''}) material!:string; @Column({default:''}) deadline!:string; @Column({default:''}) location!:string; @Column({default:''}) artworkUrl!:string; @Column({default:''}) artworkName!:string; @Column({type:'text',default:''}) message!:string; @Column({default:'New'}) status!:'New'|'Contacted'|'Quoted'|'Won'|'Closed'; @CreateDateColumn() createdAt!:Date; @UpdateDateColumn() updatedAt!:Date; }

export type OrderSource = 'online' | 'walk_in' | 'salesperson' | 'affiliate';
export type OrderStatus = 'pending_review' | 'awaiting_payment' | 'paid' | 'artwork_review' | 'awaiting_proof' | 'ready_for_production' | 'in_production' | 'quality_check' | 'ready' | 'out_for_delivery' | 'completed' | 'on_hold' | 'cancelled';
export type ProductionStage = 'intake' | 'design' | 'internal_review' | 'client_review' | 'convert' | 'print' | 'finishing' | 'produce' | 'in_progress' | 'deliver' | 'blocked' | 'cancelled';

@Entity('service_price_rules')
export class ServicePriceRule {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) code!: string;
  @Column() name!: string;
  @Column() material!: string;
  @Column({ default: 'large_format_area' }) calculator!: string;
  @Column('integer') employeeRatePesewas!: number;
  @Column('integer') marketerRatePesewas!: number;
  @Column('integer',{default:0}) affiliateRatePesewas!: number;
  @Column('integer') walkInRatePesewas!: number;
  @Column('integer') onlineRatePesewas!: number;
  @Column('integer',{ default: 1 }) version!: number;
  @Column('integer',{ default: 10000 }) designMinimumPesewas!: number;
  @Column({ default: 'nearest_cedi' }) roundingMode!: 'nearest_cedi'|'up_to_cedi';
  @Column({ type: 'text', default: '[]' }) rolls!: string; // JSON RollWidth[], see roll-sizes.ts
  @Column('float',{ default: 50 }) rollLengthMetres!: number;
  @Column({ default: true }) active!: boolean;
  @Column({ default: 'finish' }) category!: 'banner'|'sticker'|'board'|'fabric'|'finish';
  @Column({ type: 'text', default: '' }) description!: string;
  @Column({ type: 'text', default: '' }) typicalUses!: string;
  @Column({ default: '' }) badge!: string;
  @Column({ type: 'text', default: '' }) outcomes!: string; // comma-separated outcome slugs, e.g. "shop-signage,events"
  @Column({ default: '' }) imageUrl!: string;
  @Column('integer', { default: 0 }) sortOrder!: number;
  /** Off for materials sold in set sizes only; then `fixedSizes` lists them. */
  @Column({ default: true }) allowCustomSize!: boolean;
  @Column({ type: 'text', default: '' }) fixedSizes!: string; // JSON MaterialSize[], see material-sizes.ts
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('service_price_rule_versions')
export class ServicePriceRuleVersion {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() ruleId!: string;
  @Column() code!: string;
  @Column() name!: string;
  @Column() material!: string;
  @Column() calculator!: string;
  @Column('integer') version!: number;
  @Column('integer') employeeRatePesewas!: number;
  @Column('integer') marketerRatePesewas!: number;
  @Column('integer',{default:0}) affiliateRatePesewas!: number;
  @Column('integer') walkInRatePesewas!: number;
  @Column('integer') onlineRatePesewas!: number;
  @Column('integer') designMinimumPesewas!: number;
  @Column() roundingMode!: string;
  @Column({ type: 'text', default: '[]' }) rolls!: string; // JSON RollWidth[], see roll-sizes.ts
  @Column('float',{ default: 50 }) rollLengthMetres!: number;
  @Column() publishedBy!: string;
  @CreateDateColumn() publishedAt!: Date;
}

@Entity('pricing_rule_drafts')
export class PricingRuleDraft {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() ruleId!: string;
  @Column() code!: string;
  @Column() name!: string;
  @Column() material!: string;
  @Column() calculator!: string;
  @Column('integer') baseVersion!: number;
  @Column('integer') employeeRatePesewas!: number;
  @Column('integer') marketerRatePesewas!: number;
  @Column('integer',{default:0}) affiliateRatePesewas!: number;
  @Column('integer') walkInRatePesewas!: number;
  @Column('integer') onlineRatePesewas!: number;
  @Column('integer') designMinimumPesewas!: number;
  @Column({ default: 'nearest_cedi' }) roundingMode!: string;
  @Column({ type: 'text', default: '[]' }) rolls!: string; // JSON RollWidth[], see roll-sizes.ts
  @Column('float',{ default: 50 }) rollLengthMetres!: number;
  @Column({ default: 'draft' }) status!: 'draft'|'published'|'superseded';
  @Column() createdBy!: string;
  @Column() updatedBy!: string;
  @Column({ default: '' }) changeNote!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('estimates')
export class Estimate {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) publicId!: string;
  @Column() calculator!: string;
  @Column() disposition!: 'final'|'provisional'|'manual_review'|'invalid';
  @Column() serviceCode!: string;
  @Column('integer') ruleVersion!: number;
  @Column() priceBook!: string;
  @Column('integer') subtotalPesewas!: number;
  @Column('integer') designFeePesewas!: number;
  @Column('integer') totalPesewas!: number;
  @Column() currency!: string;
  @Column() fingerprint!: string;
  @Column({ type: 'text' }) inputSnapshot!: string;
  @Column({ type: 'text' }) calculationSnapshot!: string;
  @Column() expiresAt!: Date;
  @CreateDateColumn() createdAt!: Date;
}

/**
 * A customer is identified by email, which is the stable key across guest
 * orders. Checkout stays guest-only; this record is derived from the orders
 * themselves so repeat buyers roll up into one profile for reporting, and so
 * customer logins can be added later without re-modelling anything.
 */
@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn('uuid') id!: string;
  /** Null for a walk-in identified only by phone; several may coexist. */
  @Index() @Column({ type: 'varchar', unique: true, nullable: true }) email!: string | null;
  @Column({ default: '' }) name!: string;
  @Column({ default: '' }) company!: string;
  /** Canonical phone keys, comma-delimited on both sides for exact LIKE lookup. */
  @Index() @Column({ type: 'text', default: '' }) phoneIndex!: string;
  /** Every distinct phone number seen on this customer's orders, newest first. */
  @Column({ type: 'text', default: '[]' }) phones!: string;
  @Column('integer', { default: 0 }) orderCount!: number;
  @Column('integer', { default: 0 }) lifetimeValuePesewas!: number;
  @Column({ type: Date, nullable: true }) firstOrderAt!: Date | null;
  @Column({ type: Date, nullable: true }) lastOrderAt!: Date | null;
  /** Fields a staff member has manually edited, so the next order no longer overwrites them. */
  @Column({ type: 'text', default: '[]' }) lockedFields!: string;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) orderNumber!: string;
  @Column({type: 'varchar', nullable: true, unique: true}) requestKey!: string | null;
  @Column({default: ''}) salesperson!: string;
  /** The staff member who took the order; empty for online orders. */
  @Column({default: ''}) takenBy!: string;
  /** The customer pays after the work is done; an employee vouches and answers for the balance. */
  @Column({default: false}) payLater!: boolean;
  @Column({default: ''}) voucherEmail!: string;
  @Column({default: ''}) voucherName!: string;
  @Column('integer', {default: 0}) deliveryFeePesewas!: number;
  /** Internal marker that the order total already includes the mobile money 1%, so it is never added twice. */
  @Column('integer', {default: 0}) momoUpliftPesewas!: number;
  @Column({ default: 'online' }) source!: OrderSource;
  @Index() @Column({ default: '' }) customerId!: string;
  @Column() customerName!: string;
  @Column() customerEmail!: string;
  @Column({ default: '' }) customerPhone!: string;
  @Column({ default: 'pending_review' }) status!: OrderStatus;
  @Column({ default: 'unpaid' }) paymentStatus!: 'unpaid'|'pending'|'paid'|'part_paid'|'part_refunded'|'refunded';
  @Column('integer', { default: 0 }) refundedPesewas!: number;
  @Column({ type: 'text', default: '' }) refundReason!: string;
  @Column({ type: Date, nullable: true }) refundedAt!: Date | null;
  @Column({ default: '' }) refundedBy!: string;
  @Column({ default: '' }) paymentProvider!: string;
  @Column({ default: '' }) paymentReference!: string;
  @Column('integer',{ default: 0 }) subtotalPesewas!: number;
  @Column('integer',{ default: 0 }) designFeePesewas!: number;
  @Column('integer',{ default: 0 }) totalPesewas!: number;
  @Column({ default: false }) requiresReview!: boolean;
  @Column({ default: '' }) promisedDate!: string;
  @Column({ type: 'text', default: '' }) customerNote!: string;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** One row per edit of an order: what changed, who changed it, when and from where. */
@Entity('order_revisions')
export class OrderRevision {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column('integer') version!: number;
  @Column({ type: 'text' }) changes!: string; // JSON { field: { from, to } }
  @Column({ type: 'text' }) reason!: string;
  @Column() changedBy!: string;
  @Column({ default: '' }) place!: string;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('payment_transactions')
export class PaymentTransaction {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() orderId!: string;
  @Column() orderNumber!: string;
  @Column() provider!: 'paystack'|'cash'|'momo'|'bank_transfer'|'cheque';
  @Column({ unique: true }) reference!: string;
  @Column('integer') amountPesewas!: number;
  @Column({type: Date, nullable: true}) paidAt!: Date | null;
  @Column({default: ''}) recordedBy!: string;
  @Column({default: ''}) externalReference!: string;
  /** Extra charged on top of the amount when the customer pays by mobile money (1%). */
  @Column('integer',{default:0}) feePesewas!: number;
  @Column({default: ''}) proofUrl!: string;
  @Column() currency!: 'GHS';
  @Column({ default: 'initialized' }) status!: 'initialized'|'pending'|'paid'|'failed'|'abandoned'|'refunded';
  @Column({ default: '' }) authorizationUrl!: string;
  @Column({ default: '' }) accessCode!: string;
  @Column({ type: 'text', default: '{}' }) providerResponse!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column({ default: 'large_format' }) kind!: 'large_format' | 'product' | 'custom' | 'customization' | 'secretarial' | 'pullup' | 'dtf';
  @Column({ default: '' }) productId!: string;
  @Column() serviceCode!: string;
  @Column() name!: string;
  @Column('integer') quantity!: number;
  @Column('integer') unitPricePesewas!: number;
  @Column('integer') totalPesewas!: number;
  @Column({ type: 'text' }) specification!: string;
}

@Entity('production_jobs')
@Index('idx_production_jobs_order_item_unique', ['orderItemId'], {unique: true})
export class ProductionJob {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column() orderItemId!: string;
  @Column() orderNumber!: string;
  @Column() jobNumber!: string;
  @Column() customerName!: string;
  @Column() serviceCode!: string;
  @Column() title!: string;
  @Column('integer') quantity!: number;
  @Column({ default: 'intake' }) stage!: ProductionStage;
  @Column({ default: 'normal' }) priority!: 'low'|'normal'|'rush';
  @Column({ default: '' }) assignedTo!: string;
  @Column({ default: '' }) dueDate!: string;
  @Column({ type: 'text', default: '{}' }) specification!: string;
  @Column({ default: '' }) internalNote!: string;
  @Column() departmentId!: string;
  @Column({ default: 'pending' }) internalApprovalStatus!: 'pending' | 'approved' | 'rejected';
  @Column({ default: 'pending' }) clientApprovalStatus!: 'pending' | 'approved' | 'rejected';
  @Column({ default: '' }) technique!: string;
  @Column({ type: 'text', default: '' }) stagePlan!: string;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('production_job_activity')
export class ProductionJobActivity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() jobId!: string;
  @Column() orderId!: string;
  @Column() jobNumber!: string;
  @Column({ default: 'note' }) type!: 'note'|'stage_change'|'assignment'|'system';
  @Column({ default: '' }) fromStage!: string;
  @Column({ default: '' }) toStage!: string;
  @Column({ type: 'text', default: '' }) note!: string;
  @Column({ default: 'system' }) actor!: string;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('order_status_history')
export class OrderStatusHistory {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column() status!: OrderStatus;
  @Column({ default: '' }) note!: string;
  @Column({ default: 'system' }) actor!: string;
  @Column({ default: true }) customerVisible!: boolean;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('order_tracking_otps')
export class OrderTrackingOtp {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column() emailHash!: string;
  @Column() codeHash!: string;
  @Column() expiresAt!: Date;
  @Column('integer',{ default: 0 }) attempts!: number;
  @Column({ default: false }) consumed!: boolean;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('notification_outbox')
export class NotificationOutbox {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() orderId!: string;
  @Column() channel!: 'email'|'whatsapp'|'sms';
  @Column() recipient!: string;
  @Column() template!: string;
  @Column({ type: 'text' }) payload!: string;
  @Column({ default: 'pending' }) status!: 'pending'|'sending'|'sent'|'failed'|'skipped';
  @Column('integer',{ default: 0 }) attempts!: number;
  @Column({ default: '' }) lastError!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/* ------------------------------------------------------------------
   People & payroll
   A User is a login. An Employee is the person: the one the business
   pays, schedules and measures. Not every employee needs a login (a
   press operator may never touch the admin), and not every login is
   payroll-bearing, so the two are linked rather than merged.
   ------------------------------------------------------------------ */

export type PayType = 'monthly' | 'daily' | 'hourly';
export type EmploymentStatus = 'active' | 'suspended' | 'terminated';

@Entity('employees')
export class Employee {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) staffNumber!: string;
  @Column() fullName!: string;
  @Column({ default: '' }) email!: string;
  @Column({ default: '' }) phone!: string;
  /** Links to a User row when this person also has an admin login. */
  @Index() @Column({ default: '' }) userId!: string;
  @Column({ default: '' }) jobTitle!: string;
  @Column({ default: 'production' }) department!: string;
  @Column({ default: 'active' }) employmentStatus!: EmploymentStatus;
  @Column({ default: 'monthly' }) payType!: PayType;
  /** Monthly salary, daily rate or hourly rate depending on payType. */
  @Column('integer', { default: 0 }) payRatePesewas!: number;
  @Column({ default: '' }) bankName!: string;
  @Column({ default: '' }) bankAccount!: string;
  @Column({ default: '' }) momoNumber!: string;
  @Column({ default: '' }) ssnitNumber!: string;
  @Column({ default: '' }) hiredOn!: string;
  @Column({ type: 'text', default: '' }) notes!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** One clock-in/clock-out pair. Open shifts have no clockOut yet. */
@Entity('attendance_records')
export class AttendanceRecord {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() employeeId!: string;
  @Column() employeeName!: string;
  /** Local workday (YYYY-MM-DD) so a night shift still books to its start day. */
  @Index() @Column() workDate!: string;
  @Column({ type: Date }) clockIn!: Date;
  @Column({ type: Date, nullable: true }) clockOut!: Date | null;
  @Column('integer', { default: 0 }) minutesWorked!: number;
  @Column('integer', { default: 0 }) overtimeMinutes!: number;
  @Column({ default: 'present' }) status!: 'present'|'late'|'absent'|'leave'|'holiday';
  @Column({ type: 'text', default: '' }) note!: string;
  @Column({ default: '' }) recordedBy!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** A pay run covering a date range: draft → approved → paid. */
@Entity('payroll_runs')
export class PayrollRun {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) reference!: string;
  @Column({type:'text',default:'{}'}) policySnapshot!: string;
  @Column() periodStart!: string;
  @Column() periodEnd!: string;
  @Column({ default: 'draft' }) status!: 'draft'|'approved'|'paid'|'cancelled';
  @Column('integer', { default: 0 }) grossPesewas!: number;
  @Column('integer', { default: 0 }) deductionsPesewas!: number;
  @Column('integer', { default: 0 }) netPesewas!: number;
  @Column('integer', { default: 0 }) payslipCount!: number;
  @Column({ default: '' }) preparedBy!: string;
  @Column({ default: '' }) approvedBy!: string;
  @Column({ type: Date, nullable: true }) paidAt!: Date | null;
  @Column({ type: 'text', default: '' }) note!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** One employee's line in a pay run, with the maths kept for the record. */
@Entity('payslips')
export class Payslip {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() payrollRunId!: string;
  @Index() @Column() employeeId!: string;
  @Column() employeeName!: string;
  @Column() staffNumber!: string;
  @Column({ default: 'monthly' }) payType!: PayType;
  @Column('integer', { default: 0 }) payRatePesewas!: number;
  @Column('integer', { default: 0 }) daysWorked!: number;
  @Column('integer', { default: 0 }) minutesWorked!: number;
  @Column('integer', { default: 0 }) overtimeMinutes!: number;
  @Column('integer', { default: 0 }) basePesewas!: number;
  @Column('integer', { default: 0 }) overtimePesewas!: number;
  @Column('integer', { default: 0 }) bonusPesewas!: number;
  @Column('integer', { default: 0 }) deductionsPesewas!: number;
  @Column('integer', { default: 0 }) grossPesewas!: number;
  @Column('integer', { default: 0 }) netPesewas!: number;
  @Column({ type: 'text', default: '' }) note!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** Single-use, short-lived password reset grant. Only the hash is stored. */
@Entity('password_reset_tokens')
export class PasswordResetToken {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() userId!: string;
  @Index() @Column() tokenHash!: string;
  @Column({ type: Date }) expiresAt!: Date;
  @Column({ type: Date, nullable: true }) usedAt!: Date | null;
  @Column({ default: '' }) requestedIp!: string;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('order_refunds')
export class OrderRefund {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column({unique: true}) requestKey!: string;
  @Column('integer') amountPesewas!: number;
  @Column() method!: string;
  @Column() externalReference!: string;
  @Column('text') reason!: string;
  @Column() recordedBy!: string;
  @Column({type: Date}) occurredAt!: Date;
  @Column('text') policySnapshot!: string;
  @Column({default: false}) cancelRemainingWork!: boolean;
  @CreateDateColumn() createdAt!: Date;
}
@Entity('business_policies')
export class BusinessPolicy {
  @Column({primary: true}) id!: string;
  @Column('text') value!: string;
  @UpdateDateColumn() updatedAt!: Date;
}

/** One row per order released into production while unpaid: who allowed it, and why. */
@Entity('release_overrides')
export class ReleaseOverride {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() orderId!: string;
  @Column() orderNumber!: string;
  @Column('text') reason!: string;
  @Column() actorEmail!: string;
  @CreateDateColumn() createdAt!: Date;
}

export const MATERIAL_CATEGORIES = ['media', 'ink', 'supplies', 'hardware', 'machine'] as const;
export type MaterialCategory = (typeof MATERIAL_CATEGORIES)[number];

/** A raw consumable (vinyl, ink, paper) tracked separately from finished-goods Product stock. */
@Entity('material_items')
export class MaterialItem {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() name!: string;
  @Column() unit!: string;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) stockQuantity!: number;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) lowStockThreshold!: number;
  @Column({default:'count'}) kind!: 'roll' | 'count';
  @Column({default:'media'}) category!: MaterialCategory;
  @Column('decimal',{precision:12,scale:4,nullable:true,transformer:{to:(v:number|null)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) rollWidthMetres!: number | null;
  @Column({type:'varchar',nullable:true}) serviceCode!: string | null;
  @Column('decimal',{precision:5,scale:2,default:90,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) tolerancePercent!: number;
  @Column({ type: Date, nullable: true }) lowStockNotifiedAt!: Date | null;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

const numeric={to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)};

/**
 * One physical roll. The material item is the stock line for a roll width; its
 * quantity is always the sum of its rolls' remaining length.
 */
@Entity('material_rolls')
export class MaterialRoll {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() materialItemId!: string;
  @Index() @Column() serviceCode!: string;
  @Column('decimal',{precision:12,scale:4,transformer:numeric}) widthInches!: number;
  @Column() label!: string;
  @Column('decimal',{precision:12,scale:2,transformer:numeric}) initialMetres!: number;
  @Column('decimal',{precision:12,scale:2,transformer:numeric}) remainingMetres!: number;
  @Column({default:'system'}) receivedBy!: string;
  @Column('decimal',{precision:14,scale:4,default:0,transformer:numeric}) unitCostPesewas!: number;
  @Column('integer',{default:1}) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** What was paid for a purchase of material, and when it was bought. */
@Entity('material_purchases')
export class MaterialPurchase {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() materialItemId!: string;
  @Column() materialName!: string;
  @Column('decimal',{precision:12,scale:2,transformer:numeric}) quantity!: number;
  @Column() unit!: string;
  @Column('integer') costPesewas!: number;
  @Index() @Column() purchasedOn!: string;
  @Column({default:''}) supplier!: string;
  @Column() recordedBy!: string;
  @CreateDateColumn() createdAt!: Date;
}

/** Mirrors StockActivity for material_items instead of products. */
@Entity('material_stock_activity')
export class MaterialStockActivity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() materialItemId!: string;
  @Column() materialName!: string;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) previousQuantity!: number;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) newQuantity!: number;
  @Column() reason!: string;
  @Column() actorEmail!: string;
  @CreateDateColumn() createdAt!: Date;
}

export const WASTE_REASONS = ['misprint', 'cutting_error', 'machine_fault', 'damaged_roll', 'other'] as const;

/** One row per (job, material) consumption event, logged by staff working the job. */
@Entity('material_consumption')
export class MaterialConsumption {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() jobId!: string;
  @Column() materialItemId!: string;
  @Column() materialName!: string;
  @Column({type:'varchar',nullable:true}) rollId!: string | null;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) quantity!: number;
  @Column() unit!: string;
  @Column('decimal',{precision:12,scale:2,default:0,transformer:numeric}) wastedQuantity!: number;
  @Column({default:''}) wasteReason!: string;
  @Column({default:''}) wasteNote!: string;
  @Column('decimal',{precision:14,scale:4,default:0,transformer:numeric}) unitCostPesewas!: number;
  @Column('integer',{default:0}) costPesewas!: number;
  @Column({default:''}) fitWarning!: string;
  @Column({default:false}) fitBypassed!: boolean;
  /** What staff typed when it differs from the stock unit; quantity above is already converted. */
  @Column({type:'varchar',nullable:true}) enteredUnit!: string | null;
  @Column('decimal',{precision:12,scale:2,nullable:true,transformer:{to:(v:number|null)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) enteredQuantity!: number | null;
  @Column('decimal',{precision:12,scale:2,nullable:true,transformer:{to:(v:number|null)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) enteredWastedQuantity!: number | null;
  @Column() recordedBy!: string;
  @CreateDateColumn() createdAt!: Date;
}

/** Ground-truth physical count, frozen against the target's tolerance at record time. */
@Entity('material_physical_counts')
@Index(['targetKind', 'targetId'])
export class MaterialPhysicalCount {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() targetKind!: 'material_item' | 'product';
  @Column() targetId!: string;
  @Column() targetName!: string;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) measuredQuantity!: number;
  @Column('decimal',{precision:12,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) expectedQuantity!: number;
  @Column('decimal',{precision:5,scale:2,nullable:true,transformer:{to:(v:number|null)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) accountedForPercent!: number | null;
  @Column('decimal',{precision:5,scale:2,transformer:{to:(v:number)=>v,from:(v:string|number|null)=>v==null?v:Number(v)}}) toleranceAtRecordPercent!: number;
  @Column() recordedBy!: string;
  @CreateDateColumn() recordedAt!: Date;
  @Column({type:'varchar',nullable:true}) note!: string | null;
}

/** Records a processed offline command once, so a retried submission returns the original result instead of re-applying it. */
@Entity('synced_commands')
export class SyncedCommand {
  @PrimaryColumn() id!: string;
  @Column() deviceId!: string;
  @Column() actorEmail!: string;
  @Column({ type: 'text' }) result!: string;
  @CreateDateColumn() createdAt!: Date;
}

/** An optional extra on a print job (lamination, eyelets, cutting), priced from settings the admin edits. */
@Entity('finishing_options')
export class FinishingOption {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) code!: 'lamination' | 'cutting' | 'eyelets';
  @Column() name!: string;
  @Column({ default: true }) active!: boolean;
  @Column({ type: 'text', default: '[]' }) serviceCodes!: string; // JSON string[]; empty means every material
  @Column({ type: 'text', default: '{}' }) config!: string; // JSON, shape depends on the code
  @Column({ default: 'system' }) updatedBy!: string;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** Fixed price of a pull-up banner for a material, service level and size. */
@Entity('pullup_prices')
@Index(['material', 'level', 'sizeCm'], { unique: true })
export class PullUpPrice {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() material!: 'flexy' | 'pvc';
  @Column() level!: 'complete' | 'print_fix' | 'machine_only';
  @Column('integer') sizeCm!: number;
  @Column('integer') pricePesewas!: number;
  @Column({ default: true }) active!: boolean;
  @Column({ default: 'system' }) updatedBy!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** Money the business spent that is not stock: bills, repairs, transport and the like. */
@Entity('expenses')
export class Expense {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() expenseDate!: string; // YYYY-MM-DD
  @Column() category!: string;
  @Column({ default: '' }) description!: string;
  @Column('integer') amountPesewas!: number;
  @Column({ default: '' }) paidTo!: string;
  @Column({ default: 'cash' }) method!: string;
  @Column({ default: '' }) reference!: string;
  @Column({ default: '' }) receiptUrl!: string;
  @Column({ default: '' }) materialPurchaseId!: string;
  @Column() recordedBy!: string;
  @Column({ default: 'recorded' }) status!: 'recorded' | 'voided';
  @Column({ default: '' }) voidReason!: string;
  @Column({ default: '' }) voidedBy!: string;
  @Column({ type: Date, nullable: true }) voidedAt!: Date | null;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

/** What an expense looked like before each edit, so no figure is ever overwritten. */
@Entity('expense_revisions')
export class ExpenseRevision {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column() expenseId!: string;
  @Column('integer') version!: number;
  @Column({ type: 'text' }) snapshot!: string;
  @Column() changedBy!: string;
  @Column() reason!: string;
  @CreateDateColumn() createdAt!: Date;
}

/** One fixed-price secretarial service. Light and generator are the two columns of the printed price list. */
@Entity('secretarial_services')
export class SecretarialService {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) code!: string;
  @Column() category!: string;
  @Column() name!: string;
  @Column() unit!: string;
  @Column('integer') lightPesewas!: number;
  @Column({ type: 'integer', nullable: true }) generatorPesewas!: number | null;
  @Column({ default: true }) active!: boolean;
  @Column('integer', { default: 0 }) sortOrder!: number;
  @Column({ default: '' }) note!: string;
  @Column('integer', { default: 1 }) version!: number;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}
