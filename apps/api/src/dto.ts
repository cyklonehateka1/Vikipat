import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, Max, Min, MinLength, Validate, ValidateIf, ValidateNested, ValidationArguments, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CATEGORIES } from './catalog.seed';
import { TECHNIQUES } from './production-workflow';

// Defensive only today (no dangerouslySetInnerHTML downstream), but free-text fields are
// stripped of HTML tags at the DTO layer so future UI/PDF/email rendering never inherits a
// stored-XSS vector from something a customer typed.
const StripTags = () => Transform(({ value }) => (typeof value === 'string' ? value.replace(/<[^>]*>/g, '') : value));

// @ValidateIf would gate every validator on the property, not just @Min.
@ValidatorConstraint({ name: 'nonNegativeUnlessDelta' })
class NonNegativeUnlessDelta implements ValidatorConstraintInterface {
  validate(value: number, args: ValidationArguments) {
    return (args.object as { delta?: boolean }).delta ? true : value >= 0;
  }
  defaultMessage(args: ValidationArguments) {
    return `${args.property} must not be less than 0`;
  }
}
export class LoginDto { @IsEmail() email!:string; @IsString() @MinLength(8) password!:string; }
export class RequestPasswordResetDto { @IsEmail() @Length(3,254) email!:string; }
export class ResetPasswordDto { @IsString() @Length(64,64) token!:string; @IsString() @MinLength(12) @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/,{message:'Password must include upper, lower, number and symbol'}) newPassword!:string; }
export class ChangePasswordDto { @IsString() currentPassword!:string; @IsString() @MinLength(12) @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/,{message:'Password must include upper, lower, number and symbol'}) newPassword!:string; }
export class CreateProductDto { @IsString() @Length(2,120) name!:string; @IsIn(CATEGORIES) category!:string; @IsNumber({maxDecimalPlaces:2},{message:'price can have at most 2 decimal places'}) @Min(.01) @Max(1000000) price!:number; @IsString() @Length(1,40) unit!:string; @IsString() @Length(1,1000) description!:string; @IsOptional() @IsUrl({require_protocol:true}) image?:string; @IsInt() @Min(0) @Max(1000000) stock!:number; @IsOptional() @IsIn(['Active','Draft']) status?:'Active'|'Draft'; @IsOptional() @IsBoolean() featured?:boolean; @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(100) tolerancePercent?:number; }
export class UpdateProductDto { @IsOptional() @IsString() @Length(2,120) name?:string; @IsOptional() @IsIn(CATEGORIES) category?:string; @IsOptional() @IsNumber({maxDecimalPlaces:2},{message:'price can have at most 2 decimal places'}) @Min(.01) @Max(1000000) price?:number; @IsOptional() @IsString() @Length(1,40) unit?:string; @IsOptional() @IsString() @Length(1,1000) description?:string; @IsOptional() @IsUrl({require_protocol:true}) image?:string; @IsOptional() @IsInt() @Min(0) @Max(1000000) stock?:number; @IsOptional() @IsIn(['Active','Draft']) status?:'Active'|'Draft'; @IsOptional() @IsBoolean() featured?:boolean; @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(100) tolerancePercent?:number; }
export class AdjustStockDto { @IsInt() @Max(1000000) @Validate(NonNegativeUnlessDelta) stock!:number; @IsString() @Length(3,160) reason!:string; @IsOptional() @IsBoolean() delta?:boolean; @IsOptional() @IsUUID() commandId?:string; @IsOptional() @IsString() @Length(1,120) deviceId?:string; @IsOptional() @IsInt() @Min(1) expectedVersion?:number; }
export class UpdateSettingsDto { @IsString() @Length(2,100) businessName!:string; @IsString() @Matches(/^[+0-9 ()-]{8,24}$/) phone!:string; @IsString() @Length(2,150) location!:string; @IsIn(['GHS']) currency!:string; @IsString() @Length(10,500) description!:string; @IsOptional() @IsBoolean() whatsappNotificationsEnabled?:boolean; @IsOptional() @IsBoolean() smsNotificationsEnabled?:boolean; @IsOptional() @IsString() @Matches(/^\d{10,15}$/) whatsappBusinessNumber?:string; }
export class CreateQuoteDto { @IsString() @Length(2,120) name!:string; @IsOptional() @IsString() @Length(0,120) company?:string; @IsString() @Matches(/^[+0-9 ()-]{8,24}$/) phone!:string; @IsOptional() @IsEmail() email?:string; @IsIn(CATEGORIES) need!:string; @IsString() @Length(1,80) quantity!:string; @IsOptional() @IsString() @Length(0,80) size?:string; @IsOptional() @IsString() @Length(0,100) material?:string; @IsOptional() @IsString() @Length(0,40) deadline?:string; @IsOptional() @IsString() @Length(0,180) location?:string; @IsOptional() @IsUrl({require_protocol:true}) artworkUrl?:string; @IsOptional() @IsString() @Length(0,180) artworkName?:string; @IsOptional() @StripTags() @IsString() @Length(0,2000) message?:string; @IsOptional() @IsString() @Length(0,0) website?:string; }
export class UpdateQuoteStatusDto { @IsIn(['New','Contacted','Quoted','Won','Closed']) status!:'New'|'Contacted'|'Quoted'|'Won'|'Closed'; }

/** What was ticked for finishing. Cutting method is for staff only: the customer just asks for cutting. */
export class FinishingSelectionDto {
  @IsOptional() @IsBoolean() lamination?: boolean;
  @IsOptional() @IsBoolean() cutting?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(500) eyelets?: number;
  @IsOptional() @IsIn(['manual','machine']) cuttingMethod?: 'manual'|'machine';
}

export class LargeFormatEstimateDto {
  @IsString() @Length(2,80) serviceCode!: string;
  @IsOptional() @IsString() @Matches(/^EST-[A-Z0-9]{12}$/) estimateId?: string;
  @IsOptional() @IsString() @Length(20,200) fingerprint?: string;
  @IsNumber() @Min(0.1) @Max(10000) width!: number;
  @IsNumber() @Min(0.1) @Max(10000) height!: number;
  @IsIn(['ft','in','mm','cm','m']) unit!: 'ft'|'in'|'mm'|'cm'|'m';
  @IsInt() @Min(1) @Max(100000) quantity!: number;
  @IsOptional() @IsIn(['online','walk_in','marketer','affiliate','employee']) priceBook?: 'online'|'walk_in'|'marketer'|'affiliate'|'employee';
  @IsOptional() @IsBoolean() needsDesign?: boolean;
  @IsOptional() @IsInt() @Min(10000) @Max(100000000) designFeePesewas?: number;
  @IsOptional() @ValidateNested() @Type(() => FinishingSelectionDto) finishing?: FinishingSelectionDto;
  @IsOptional() @IsNumber() @Min(0.5) @Max(50) rollFeet?: number;
}

export class OrderLineItemDto {
  @IsIn(['large_format','product','custom','customization','secretarial','pullup','dtf']) type!: 'large_format'|'product'|'custom'|'customization'|'secretarial'|'pullup'|'dtf';
  @ValidateIf(o=>o.type==='dtf') @IsIn(['A1','A2','A3','A4']) dtfSize?:string;
  @ValidateIf(o=>o.type==='secretarial') @IsString() @Length(2,80) secretarialCode?:string;
  @ValidateIf(o=>['custom','customization'].includes(o.type)) @IsString() @Length(2,160) name?:string;
  @IsOptional() @IsInt() @Min(1) @Max(100000000) unitPricePesewas?:number;
  @IsOptional() @StripTags() @IsString() @Length(0,2000) description?:string;
  @IsOptional() @IsUrl({require_protocol:true}) artworkUrl?:string;
  @IsOptional() @IsString() @Length(0,180) artworkName?:string;

  // large_format fields — price is always computed server-side from the
  // live rate table at order time (see OrderService.estimate), never from
  // anything the client sends. estimateId/fingerprint are optional and, if
  // present, are only a light sanity check (see assertEstimateMatches) —
  // per-sq-ft rates change rarely enough that requiring a fresh quote on
  // every checkout isn't worth the friction.
  @ValidateIf(o => o.type === 'large_format') @IsString() @Length(2,80) serviceCode?: string;
  @IsOptional() @IsString() @Matches(/^EST-[A-Z0-9]{12}$/) estimateId?: string;
  @IsOptional() @IsString() @Length(20,200) fingerprint?: string;
  @ValidateIf(o => o.type === 'large_format') @IsNumber() @Min(0.1) @Max(10000) width?: number;
  @ValidateIf(o => o.type === 'large_format') @IsNumber() @Min(0.1) @Max(10000) height?: number;
  @ValidateIf(o => o.type === 'large_format') @IsIn(['ft','in','mm','cm','m']) unit?: 'ft'|'in'|'mm'|'cm'|'m';
  @IsOptional() @IsBoolean() needsDesign?: boolean;
  @IsOptional() @IsInt() @Min(10000) @Max(100000000) designFeePesewas?: number;
  @IsOptional() @ValidateNested() @Type(() => FinishingSelectionDto) finishing?: FinishingSelectionDto;
  @IsOptional() @IsNumber() @Min(0.5) @Max(50) rollFeet?: number;

  // pull-up banner fields
  @ValidateIf(o => o.type === 'pullup') @IsIn(['flexy','pvc']) pullupMaterial?: 'flexy'|'pvc';
  @ValidateIf(o => o.type === 'pullup') @IsIn(['complete','print_fix','machine_only']) pullupLevel?: 'complete'|'print_fix'|'machine_only';
  @ValidateIf(o => o.type === 'pullup') @IsInt() @Min(20) @Max(300) pullupSizeCm?: number;

  // product fields
  @ValidateIf(o => o.type === 'product') @IsUUID() productId?: string;

  // shared
  @IsInt() @Min(1) @Max(100000) quantity!: number;
}

export class CreateGuestOrderDto {
  @IsString() @Length(2,120) customerName!: string;
  @ValidateIf(o=>Boolean(o.customerEmail)) @IsEmail() customerEmail!: string;
  @IsOptional() @IsUUID() requestKey?:string;
  @IsOptional() @IsString() @Length(0,120) salesperson?:string;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) deliveryFeePesewas?:number;
  @IsOptional() @IsString() @Matches(/^[+0-9 ()-]{8,24}$/) customerPhone?: string;
  @IsOptional() @IsIn(['online','walk_in','salesperson','affiliate']) source?: 'online'|'walk_in'|'salesperson'|'affiliate';
  @ValidateNested({ each: true }) @Type(() => OrderLineItemDto) @ArrayMinSize(1) @ArrayMaxSize(30) items!: OrderLineItemDto[];
  @IsOptional() @StripTags() @IsString() @Length(0,1000) customerNote?: string;
  @IsOptional() @IsString() @Length(0,80) fulfilmentMethod?: string;
  @IsOptional() @IsString() @Length(0,250) deliveryAddress?: string;
  @IsOptional() @IsString() @Length(0,120) deliveryLandmark?: string;
  @IsOptional() @IsString() @Length(0,40) requestedDate?: string;
  @IsOptional() @IsString() @Length(0,500) artworkUrl?: string;
  @IsOptional() @IsString() @Length(0,180) artworkName?: string;
  @IsOptional() @IsString() @Length(0,500) artworkLink?: string;
  @IsOptional() @IsIn(['upload','link','design_service','later']) artworkOption?: 'upload'|'link'|'design_service'|'later';
  @IsOptional() @IsString() @Length(0,0) website?: string;
  /** Staff orders only: the customer pays later and the employee named in voucherEmail answers for it. */
  @IsOptional() @IsBoolean() payLater?: boolean;
  @IsOptional() @IsString() @Length(0,254) voucherEmail?: string;
}

/** Payment taken at the counter, recorded together with the order so it also survives an offline queue. */
export class OrderPaymentDto {
  @IsUUID() requestKey!: string;
  /** Left out, it means the whole order total (older queued orders). */
  @IsOptional() @IsInt() @Min(1) @Max(100000000) amountPesewas?: number;
  @IsIn(['cash','momo','bank_transfer','cheque']) method!: 'cash'|'momo'|'bank_transfer'|'cheque';
  @IsOptional() @IsString() @Length(0,150) externalReference?: string;
  @IsOptional() @IsUrl({require_protocol:true}) proofUrl?: string;
  @IsISO8601({strict:true}) occurredAt!: string;
}
export class StaffOrderDto extends CreateGuestOrderDto {
  @IsOptional() @ValidateNested() @Type(() => OrderPaymentDto) payment?: OrderPaymentDto;
  /** One entry per method when a customer splits the payment, e.g. part cash and part mobile money. */
  @IsOptional() @ValidateNested({ each: true }) @Type(() => OrderPaymentDto) @ArrayMaxSize(4) payments?: OrderPaymentDto[];
}

/** Public checkout requires an explicit choice; staff orders use their own payment workflow. */
export class CreateOnlineOrderDto extends CreateGuestOrderDto {
  @IsString()
  @IsIn(['mobile_money'], {message: 'Select Mobile Money: paymentMethod must be exactly mobile_money'})
  paymentMethod!: 'mobile_money';
}

export class RequestTrackingOtpDto {
  @IsString() @Matches(/^VP-[A-Z0-9]{8}$/) orderNumber!: string;
  @IsEmail() email!: string;
}

export class VerifyTrackingOtpDto extends RequestTrackingOtpDto {
  @IsString() @Matches(/^\d{6}$/) code!: string;
}

export const ORDER_STATUSES=['pending_review','awaiting_payment','paid','artwork_review','awaiting_proof','ready_for_production','in_production','quality_check','ready','out_for_delivery','completed','on_hold','cancelled'] as const;
export const PRODUCTION_STAGES=['intake','design','internal_review','client_review','convert','print','finishing','produce','in_progress','deliver','blocked','cancelled'] as const;
export class UpdateOrderStatusDto {
  @IsIn(ORDER_STATUSES) status!: typeof ORDER_STATUSES[number];
  @IsOptional() @IsString() @Length(0,500) note?: string;
  @IsOptional() @IsBoolean() customerVisible?: boolean;
}

export class UpdateProductionJobDto {
  @ValidateIf(o => o.approvalGate === undefined) @IsIn(PRODUCTION_STAGES) stage?: typeof PRODUCTION_STAGES[number];
  @IsOptional() @IsString() @Length(0,120) assignedTo?: string;
  @IsOptional() @IsString() @Length(0,40) dueDate?: string;
  @IsOptional() @IsString() @Length(0,500) internalNote?: string;
  @IsOptional() @IsIn(['internal','client']) approvalGate?: 'internal'|'client';
  @ValidateIf(o => o.approvalGate !== undefined) @IsBoolean() approved?: boolean;
  @IsOptional() @IsIn(TECHNIQUES) technique?: string;
  @IsOptional() @IsIn(['manual','machine']) cuttingMethod?: 'manual'|'machine';
  @IsOptional() checklist?: Record<string,boolean>;
  @IsOptional() @IsUUID() commandId?: string;
  @IsOptional() @IsString() @Length(1, 120) deviceId?: string;
  @IsOptional() @IsInt() @Min(1) expectedVersion?: number;
}

export class AddProductionJobNoteDto {
  @IsString() @Length(1,1000) note!: string;
}

export class ReleaseOrderDto {
  @IsOptional() @IsString() @Length(10, 500) @Matches(/\S/) overrideReason?: string;
  @IsOptional() @IsUUID() commandId?: string;
  @IsOptional() @IsString() @Length(1, 120) deviceId?: string;
  @IsOptional() @IsInt() @Min(1) expectedVersion?: number;
}

export class CreateMaterialItemDto {
  @IsString() @Length(2,120) name!:string;
  @IsString() @Length(1,40) unit!:string;
  @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) stockQuantity!:number;
  @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) lowStockThreshold!:number;
  @IsOptional() @IsIn(['roll','count']) kind?:'roll'|'count';
  @IsOptional() @IsIn(['media','ink','supplies','hardware','machine']) category?:'media'|'ink'|'supplies'|'hardware'|'machine';
  @ValidateIf(o=>o.kind==='roll') @IsNumber() @Min(0.01) @Max(10000) rollWidthValue?:number;
  @ValidateIf(o=>o.kind==='roll') @IsIn(['ft','in','cm']) rollWidthUnit?:'ft'|'in'|'cm';
  @ValidateIf(o=>o.kind==='roll') @IsString() @Length(2,80) serviceCode?:string;
  @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(100) tolerancePercent?:number;
  @ValidateIf(o=>o.kind==='roll') @IsOptional() @IsInt() @Min(1) @Max(200) rollCount?:number;
  @ValidateIf(o=>o.kind==='roll') @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(1) @Max(1000) rollLengthMetres?:number;
  @IsOptional() @IsInt() @Min(1) @Max(1000000000) costPesewas?:number;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) purchasedOn?:string;
  @IsOptional() @IsString() @Length(0,120) supplier?:string;
}
export class UpdateMaterialItemDto {
  @IsOptional() @IsString() @Length(2,120) name?:string;
  @IsOptional() @IsString() @Length(1,40) unit?:string;
  @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) stockQuantity?:number;
  @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) lowStockThreshold?:number;
  @IsOptional() @IsIn(['media','ink','supplies','hardware','machine']) category?:'media'|'ink'|'supplies'|'hardware'|'machine';
  @IsOptional() @IsIn(['roll','count']) kind?:'roll'|'count';
  @ValidateIf(o=>o.kind==='roll') @IsNumber() @Min(0.01) @Max(10000) rollWidthValue?:number;
  @ValidateIf(o=>o.kind==='roll') @IsIn(['ft','in','cm']) rollWidthUnit?:'ft'|'in'|'cm';
  @ValidateIf(o=>o.kind==='roll') @IsString() @Length(2,80) serviceCode?:string;
  @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(100) tolerancePercent?:number;
}
export class RecordPhysicalCountDto {
  @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) measuredQuantity!:number;
  @IsOptional() @IsString() @Length(0,500) note?:string;
  @IsOptional() @IsUUID() commandId?:string;
  @IsOptional() @IsString() @Length(1,120) deviceId?:string;
  @IsOptional() @IsInt() @Min(1) expectedVersion?:number;
}
export class AdjustMaterialStockDto {
  @IsNumber({maxDecimalPlaces:2}) @Max(1000000) @Validate(NonNegativeUnlessDelta) stockQuantity!:number;
  @IsString() @Length(3,160) reason!:string;
  @IsOptional() @IsBoolean() delta?:boolean;
  @IsOptional() @IsInt() @Min(1) @Max(1000000000) costPesewas?:number;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) purchasedOn?:string;
  @IsOptional() @IsString() @Length(0,120) supplier?:string;
  @IsOptional() @IsUUID() commandId?:string;
  @IsOptional() @IsString() @Length(1,120) deviceId?:string;
  @IsOptional() @IsInt() @Min(1) expectedVersion?:number;
}
export class AddMaterialRollsDto {
  @IsInt() @Min(1) @Max(200) count!:number;
  @IsNumber({maxDecimalPlaces:2}) @Min(1) @Max(1000) lengthMetres!:number;
  @IsInt() @Min(1) @Max(1000000000) costPesewas!:number;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) purchasedOn?:string;
  @IsOptional() @IsString() @Length(0,120) supplier?:string;
}
export class RecordMaterialPurchaseDto {
  @IsNumber({maxDecimalPlaces:2}) @Min(0.01) @Max(1000000) quantity!:number;
  @IsInt() @Min(1) @Max(1000000000) costPesewas!:number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) purchasedOn!:string;
  @IsOptional() @IsString() @Length(0,120) supplier?:string;
}
export class CountRollDto {
  @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000) remainingMetres!:number;
  @IsOptional() @IsString() @Length(0,300) note?:string;
}
export class LogMaterialConsumptionDto {
  @IsUUID() materialItemId!:string;
  @IsOptional() @IsUUID() rollId?:string;
  @IsNumber({maxDecimalPlaces:2}) @Min(0.01) @Max(1000000) quantity!:number;
  @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(1000000) wastedQuantity?:number;
  @IsOptional() @IsString() @Length(0,30) wasteReason?:string;
  @IsOptional() @IsString() @Length(0,300) wasteNote?:string;
  @IsOptional() @IsBoolean() bypassFit?:boolean;
  @IsString() @Length(1,20) unit!:string;
}

export class RollWidthDto {
  @IsNumber() @Min(0.5) @Max(50) feet!: number;
  @IsNumber() @Min(1) @Max(1000) inches!: number;
  @IsOptional() @IsBoolean() billAtRoll?: boolean;
  @IsOptional() @IsBoolean() billAnyWidth?: boolean;
}

export class SavePricingDraftDto {
  @IsInt() @Min(0) @Max(100000000) employeeRatePesewas!: number;
  @IsInt() @Min(0) @Max(100000000) marketerRatePesewas!: number;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) affiliateRatePesewas?: number;
  @IsInt() @Min(0) @Max(100000000) walkInRatePesewas!: number;
  @IsInt() @Min(0) @Max(100000000) onlineRatePesewas!: number;
  @IsInt() @Min(10000) @Max(100000000) designMinimumPesewas!: number;
  @IsIn(['nearest_cedi','up_to_cedi']) roundingMode!: 'nearest_cedi'|'up_to_cedi';
  @ValidateNested({ each: true }) @Type(() => RollWidthDto) @ArrayMaxSize(20) rolls!: RollWidthDto[];
  @IsNumber() @Min(1) @Max(1000) rollLengthMetres!: number;
  @IsString() @Length(3,300) changeNote!: string;
}

export class CreateServiceRuleDto {
  @IsString() @Length(2,120) name!: string;
  @IsOptional() @IsString() @Length(2,80) @Matches(/^[a-z0-9-]+$/) code?: string;
  @IsInt() @Min(0) @Max(100000000) employeeRatePesewas!: number;
  @IsInt() @Min(0) @Max(100000000) marketerRatePesewas!: number;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) affiliateRatePesewas?: number;
  @IsInt() @Min(0) @Max(100000000) walkInRatePesewas!: number;
  @IsInt() @Min(0) @Max(100000000) onlineRatePesewas!: number;
  @IsInt() @Min(10000) @Max(100000000) designMinimumPesewas!: number;
  @IsIn(['nearest_cedi','up_to_cedi']) roundingMode!: 'nearest_cedi'|'up_to_cedi';
  @IsOptional() @ValidateNested({ each: true }) @Type(() => RollWidthDto) @ArrayMaxSize(20) rolls?: RollWidthDto[];
  @IsOptional() @IsNumber() @Min(1) @Max(1000) rollLengthMetres?: number;
}

export class MaterialSizeDto {
  @IsString() @Length(1,40) label!: string;
  @IsNumber() @Min(0.1) @Max(10000) width!: number;
  @IsNumber() @Min(0.1) @Max(10000) height!: number;
  @IsIn(['ft','in','mm','cm','m']) unit!: 'ft'|'in'|'mm'|'cm'|'m';
}

export class UpdatePricingCopyDto {
  @IsOptional() @IsIn(['banner','sticker','board','fabric','finish']) category?: 'banner'|'sticker'|'board'|'fabric'|'finish';
  @IsOptional() @IsString() @Length(0,600) description?: string;
  @IsOptional() @IsString() @Length(0,300) typicalUses?: string;
  @IsOptional() @IsString() @Length(0,40) badge?: string;
  @IsOptional() @IsString() @Length(0,300) outcomes?: string;
  @IsOptional() @IsUrl({require_protocol:true}) imageUrl?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1000) sortOrder?: number;
  @IsOptional() @IsBoolean() allowCustomSize?: boolean;
  @IsOptional() @ValidateNested({ each: true }) @Type(() => MaterialSizeDto) @ArrayMaxSize(20) fixedSizes?: MaterialSizeDto[];
}

export class TestPricingDraftDto {
  @IsNumber() @Min(0.1) @Max(10000) width!: number;
  @IsNumber() @Min(0.1) @Max(10000) height!: number;
  @IsIn(['ft','in']) unit!: 'ft'|'in';
  @IsInt() @Min(1) @Max(100000) quantity!: number;
  @IsIn(['online','walk_in','marketer','affiliate','employee']) priceBook!: 'online'|'walk_in'|'marketer'|'affiliate'|'employee';
  @IsOptional() @IsBoolean() needsDesign?: boolean;
  @IsOptional() @IsInt() @Min(10000) @Max(100000000) confirmedDesignFeePesewas?: number;
}

export class CreateCustomerDto { @StripTags() @IsString() @Length(2,120) name!:string; @IsOptional() @IsEmail() @Length(3,254) email?:string; @IsOptional() @IsString() @Matches(/^[+0-9 ()-]{8,24}$/) phone?:string; @IsOptional() @StripTags() @IsString() @Length(0,120) company?:string; @IsOptional() @IsUUID() commandId?:string; @IsOptional() @IsString() @Length(1,120) deviceId?:string; }
export class UpdateCustomerDto { @IsOptional() @StripTags() @IsString() @Length(2,120) name?:string; @IsOptional() @IsEmail() @Length(3,254) email?:string; @IsOptional() @IsString() @Matches(/^[+0-9 ()-]{8,24}$/) phone?:string; @IsOptional() @StripTags() @IsString() @Length(0,120) company?:string; @IsOptional() @IsUUID() commandId?:string; @IsOptional() @IsString() @Length(1,120) deviceId?:string; @IsOptional() @IsInt() @Min(1) expectedVersion?:number; }

export class EyeletBandDto {
  @IsNumber() @Min(0.1) @Max(100000) upToSqFt!: number;
  @IsInt() @Min(0) @Max(500) free!: number;
}
/** Settings for one finishing option; the rate fields that apply depend on which option it is. */
export class UpdateFinishingDto {
  @IsBoolean() active!: boolean;
  @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @Length(2, 80, { each: true }) serviceCodes!: string[];
  @IsOptional() @IsInt() @Min(0) @Max(100000000) ratePesewasPerSqFt?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100000000) extraPesewasEach?: number;
  @IsOptional() @ValidateNested({ each: true }) @Type(() => EyeletBandDto) @ArrayMinSize(1) @ArrayMaxSize(12) freeBands?: EyeletBandDto[];
}
export class DtfPriceDto {
  @IsIn(['A1','A2','A3','A4']) size!: string;
  @IsInt() @Min(1) @Max(100000000) pricePesewas!: number;
  @IsBoolean() active!: boolean;
}
export class SecretarialPriceDto {
  @IsString() @Length(2,80) code!:string;
  @IsInt() @Min(1) @Max(10000000) lightPesewas!:number;
  @IsOptional() @IsInt() @Min(1) @Max(10000000) generatorPesewas?:number|null;
  @IsBoolean() active!:boolean;
}
export class SaveSecretarialPricesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SecretarialPriceDto) prices!:SecretarialPriceDto[];
}
export class SaveSecretarialDiscountDto {
  @IsBoolean() active!:boolean;
  @IsInt() @Min(2) @Max(100000) minQuantity!:number;
  @IsIn(['percent','amount_per_unit']) type!:'percent'|'amount_per_unit';
  @IsInt() @Min(1) @Max(10000000) value!:number;
}
export class SetSecretarialPowerDto {
  @IsIn(['light','generator']) power!:'light'|'generator';
}
export class SaveDtfPricesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => DtfPriceDto) prices!: DtfPriceDto[];
}
export class SavePullUpPriceDto {
  @IsIn(['flexy','pvc']) material!: 'flexy'|'pvc';
  @IsIn(['complete','print_fix','machine_only']) level!: 'complete'|'print_fix'|'machine_only';
  @IsInt() @Min(20) @Max(300) sizeCm!: number;
  @IsInt() @Min(100) @Max(100000000) pricePesewas!: number;
  @IsBoolean() active!: boolean;
}

const EXPENSE_CATEGORY_LIST = ['Electricity','Water','Rent','Internet & airtime','Repairs & maintenance','Transport & delivery','Fuel & generator','Equipment & tools','Packaging & supplies','Marketing & advertising','Licences, taxes & levies','Bank & mobile money charges','Cleaning & security','Meals & staff welfare','Other'];
const EXPENSE_METHOD_LIST = ['cash','momo','bank_transfer','cheque','card'];
export class CreateExpenseDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) expenseDate!: string;
  @IsIn(EXPENSE_CATEGORY_LIST) category!: string;
  @IsOptional() @StripTags() @IsString() @Length(0,300) description?: string;
  @IsInt() @Min(1) @Max(1000000000) amountPesewas!: number;
  @IsOptional() @StripTags() @IsString() @Length(0,120) paidTo?: string;
  @IsIn(EXPENSE_METHOD_LIST) method!: string;
  @IsOptional() @StripTags() @IsString() @Length(0,120) reference?: string;
  @IsOptional() @IsString() @Length(0,500) receiptUrl?: string;
}
export class UpdateExpenseDto {
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) expenseDate?: string;
  @IsOptional() @IsIn(EXPENSE_CATEGORY_LIST) category?: string;
  @IsOptional() @StripTags() @IsString() @Length(0,300) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1000000000) amountPesewas?: number;
  @IsOptional() @StripTags() @IsString() @Length(0,120) paidTo?: string;
  @IsOptional() @IsIn(EXPENSE_METHOD_LIST) method?: string;
  @IsOptional() @StripTags() @IsString() @Length(0,120) reference?: string;
  @IsOptional() @IsString() @Length(0,500) receiptUrl?: string;
  @IsString() @Length(3,300) reason!: string;
}
export class VoidExpenseDto { @IsString() @Length(3,300) reason!: string; }
