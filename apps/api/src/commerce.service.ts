import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ArrayMaxSize, ArrayMinSize, IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, IsUrl, Length, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Request, Response } from 'express';
import { AuditLog, BusinessPolicy, NotificationOutbox, Order, OrderItem, OrderRefund, OrderRevision, OrderStatusHistory, PaymentTransaction, ProductionJob, ProductionJobActivity, QuoteRequest } from './entities';
import { lockedFindOne } from './db';
import { balances, collectedFor, paymentState, ghs, minimumDeposit, wholeCedi } from './finance';
import { NotificationService } from './notification.service';
import { ReceiptService } from './receipt.service';
import { AccessGuard, Needs, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

export const DEFAULT_POLICIES = {
  refundPolicy: 'Refunds are reviewed by an administrator. Before production, unused amounts may be refunded after accounting for agreed work already completed. Design or production already performed is reviewed individually. For defective or incorrect work, contact us with the order number and evidence so we can assess a correction, reprint or refund. Approved refunds are paid outside this app and recorded with a reference. No automatic refund deadlines or cancellation fees apply.',
  shiftMinutes: 480, workingDaysPerMonth: 26, overtimeMultiplier: 1.5, shiftStartHour: 8, lateGraceMinutes: 15,
  reportEmail: '', reportSchedule: 'off' as 'off'|'daily'|'weekly',
};
export class PolicyDto {
  @IsString() @Length(20,6000) refundPolicy!: string;
  @IsInt() @Min(60) @Max(1440) shiftMinutes!: number;
  @IsInt() @Min(1) @Max(31) workingDaysPerMonth!: number;
  @Min(1) @Max(5) overtimeMultiplier!: number;
  @IsInt() @Min(0) @Max(23) shiftStartHour!: number;
  @IsInt() @Min(0) @Max(120) lateGraceMinutes!: number;
  @IsString() @Length(0,254) reportEmail!: string;
  @IsIn(['off','daily','weekly']) reportSchedule!: 'off'|'daily'|'weekly';
}
export class RecordPaymentDto {
  @IsUUID() requestKey!: string;
  @IsInt() @Min(1) @Max(100000000) amountPesewas!: number;
  @IsIn(['cash','momo','bank_transfer','cheque']) method!: 'cash'|'momo'|'bank_transfer'|'cheque';
  @IsOptional() @IsString() @Length(0,150) externalReference?: string;
  @IsOptional() @IsUrl({require_protocol:true}) proofUrl?: string;
  @IsISO8601({strict:true}) occurredAt!: string;
}
/** Paying by mobile money adds 1% to the order itself. It is spread over the order's lines, so it reads as part of the price. */
export const MOMO_FEE_RATE = 0.01;
export const momoFee = (amountPesewas: number) => wholeCedi(amountPesewas * MOMO_FEE_RATE);

/** The new line totals once `uplift` has been spread in proportion to each line, the last line taking any rounding. */
export function spreadUplift(lines: { totalPesewas: number; quantity: number }[], uplift: number) {
  const base = lines.reduce((sum, line) => sum + line.totalPesewas, 0);
  let given = 0;
  return lines.map((line, index) => {
    const share = index === lines.length - 1 ? uplift - given : Math.round((uplift * line.totalPesewas) / base);
    given += share;
    const totalPesewas = line.totalPesewas + share;
    return { totalPesewas, unitPricePesewas: Math.round(totalPesewas / line.quantity) };
  });
}
export class RecordRefundDto extends RecordPaymentDto {
  @IsString() @Length(1,150) declare externalReference: string;
  @IsIn(['cash','momo','bank_transfer','cheque','paystack']) declare method: any;
  @IsString() @Length(3,1000) reason!: string;
  @IsBoolean() cancelRemainingWork!: boolean;
  @IsBoolean() confirmedExternalPayment!: boolean;
}
export class EditOrderDto {
  @IsOptional() @IsString() @Length(2,120) customerName?: string;
  @IsOptional() @IsString() @Length(0,254) customerEmail?: string;
  @IsOptional() @IsString() @Length(0,30) customerPhone?: string;
  @IsOptional() @IsString() @Length(0,10) promisedDate?: string;
  @IsOptional() @IsString() @Length(0,2000) customerNote?: string;
  @IsOptional() @IsString() @Length(0,120) salesperson?: string;
  @IsOptional() @IsIn(['pickup','delivery']) fulfilmentMethod?: 'pickup'|'delivery';
  @IsOptional() @IsString() @Length(0,300) deliveryAddress?: string;
  @IsOptional() @IsString() @Length(0,200) deliveryLandmark?: string;
  @IsString() @Length(3,300) reason!: string;
}
export class EmailDto {
  @IsString() @Length(3,160) subject!: string;
  @IsString() @Length(3,6000) text!: string;
}
class ConfirmQuoteItemDto {
  @IsUUID() id!: string;
  @IsInt() @Min(1) @Max(100000000) unitPricePesewas!: number;
}
export class ConfirmQuoteDto {
  @IsString() @Length(3,300) reason!: string;
  @ValidateNested({ each: true }) @Type(() => ConfirmQuoteItemDto) @ArrayMinSize(1) @ArrayMaxSize(30) items!: ConfirmQuoteItemDto[];
}
@Injectable()
export class CommerceService {
  constructor(private db:DataSource, private notifications:NotificationService) {}
  async policies() { const row=await this.db.getRepository(BusinessPolicy).findOneBy({id:'operations'}); return {...DEFAULT_POLICIES,...(row?JSON.parse(row.value):{})} as typeof DEFAULT_POLICIES; }
  async savePolicies(dto:PolicyDto, actor:string) {
    if(dto.reportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.reportEmail)) throw new BadRequestException('Enter a valid report email');
    if(dto.reportSchedule!=='off' && !dto.reportEmail) throw new BadRequestException('A report recipient is required');
    return this.db.transaction(async m=>{await m.getRepository(BusinessPolicy).save({id:'operations',value:JSON.stringify(dto)});await m.getRepository(AuditLog).save({actorEmail:actor,action:'policies_updated',entity:'business_policy',entityId:'operations',details:JSON.stringify(dto)});return dto;});
  }
  async detail(id:string,isAdmin=true) {
    const order=await this.db.getRepository(Order).findOneBy({id}); if(!order) throw new NotFoundException('Order not found');
    const [items,payments,refunds,history,revisions,jobs]=await Promise.all([this.db.getRepository(OrderItem).findBy({orderId:id}),this.db.getRepository(PaymentTransaction).findBy({orderId:id}),this.db.getRepository(OrderRefund).find({where:{orderId:id},order:{occurredAt:'ASC'}}),this.db.getRepository(OrderStatusHistory).find({where:{orderId:id},order:{createdAt:'ASC'}}),this.db.getRepository(OrderRevision).find({where:{orderId:id},order:{createdAt:'DESC'}}),this.db.getRepository(ProductionJob).find({where:{orderId:id},order:{createdAt:'ASC'}})]);
    const view={...order,...balances(order,payments),items,payments,refunds,history,revisions,jobs};
    // Refunds are for administrators only.
    return isAdmin?view:{...view,refunds:[],refundedPesewas:0,refundReason:'',refundedAt:null,refundedBy:'',refundablePesewas:0,netCollectedPesewas:view.collectedPesewas,history:history.filter(h=>!/refund/i.test(h.note||''))};
  }
  private when(value:string) {const date=new Date(value);if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()+60000)throw new BadRequestException('Payment date must be valid and cannot be in the future');return date;}
  async payment(id:string,dto:RecordPaymentDto,actor:string,opts:{skipMinimum?:boolean}={}) {
    const occurredAt=this.when(dto.occurredAt);
    const queued:string[]=[];
    const recorded=await this.db.transaction(async m=>{
      const order=await lockedFindOne(m,Order,{id});if(!order)throw new NotFoundException('Order not found');
      const reference=`MANUAL-${dto.requestKey}`;
      const proof=(dto.externalReference||'').trim();
      if(dto.method!=='cash'&&!proof&&!dto.proofUrl)throw new BadRequestException('Enter the transaction ID or upload a screenshot of the payment');
      const existing=await m.getRepository(PaymentTransaction).findOneBy({reference});
      if(existing){if(existing.orderId!==id||Math.abs(existing.amountPesewas-dto.amountPesewas)>(dto.method==='momo'?momoFee(dto.amountPesewas)+1:0)||existing.provider!==dto.method||existing.externalReference!==proof)throw new BadRequestException('This request key was used for a different payment');return existing;}
      if(order.requiresReview||order.status==='cancelled')throw new BadRequestException('Confirm pricing and an active order before recording payment');
      const payments=await m.getRepository(PaymentTransaction).findBy({orderId:id});
      const collected=collectedFor(order,payments);
      let amount=dto.amountPesewas;
      if(dto.method==='momo'&&collected===0&&!order.momoUpliftPesewas&&amount===order.totalPesewas){
        const uplift=momoFee(order.totalPesewas);
        const itemRepo=m.getRepository(OrderItem);
        const items=await itemRepo.find({where:{orderId:id},order:{id:'ASC'}});
        const next=spreadUplift(items,uplift);
        items.forEach((item,i)=>{item.totalPesewas=next[i].totalPesewas;item.unitPricePesewas=next[i].unitPricePesewas});
        await itemRepo.save(items);
        order.totalPesewas+=uplift;order.momoUpliftPesewas=uplift;
        amount=order.totalPesewas;
      }
      if(amount>order.totalPesewas-collected)throw new BadRequestException('Payment exceeds the outstanding balance');
      if(amount%100!==0&&amount!==order.totalPesewas-collected)throw new BadRequestException('Enter a whole-cedi amount');
      const after=collected+amount;
      if(!order.payLater&&!opts.skipMinimum&&after<minimumDeposit(order.totalPesewas))throw new BadRequestException(`Partial payments must bring the order to at least 70% paid (${ghs(minimumDeposit(order.totalPesewas))})`);
      const payment=await m.getRepository(PaymentTransaction).save({orderId:id,orderNumber:order.orderNumber,reference,amountPesewas:amount,provider:dto.method,currency:'GHS',status:'paid',paidAt:occurredAt,recordedBy:actor,externalReference:proof,proofUrl:dto.proofUrl||'',feePesewas:0});
      order.paymentStatus=paymentState(order.totalPesewas,collected+amount,order.refundedPesewas);
      if(order.paymentStatus==='paid'&&order.status==='awaiting_payment')order.status='paid';
      await m.getRepository(Order).save(order);
      await m.getRepository(AuditLog).save({actorEmail:actor,action:'payment_recorded',entity:'order',entityId:id,details:JSON.stringify(dto)});
      await m.getRepository(OrderStatusHistory).save({orderId:id,status:order.status,actor,customerVisible:true,note:`Payment of ${ghs(amount)} received via ${dto.method}.`});
      if(order.customerEmail){const mail=await m.getRepository(NotificationOutbox).save({orderId:id,channel:'email',recipient:order.customerEmail,template:'payment_received',payload:JSON.stringify({receiptOrderId:id,subject:`Receipt · ${order.orderNumber}`,text:`Hello ${order.customerName},\n\nWe received ${ghs(amount)} by ${dto.method}. Reference: ${dto.externalReference}.\nBalance: ${ghs((order.totalPesewas-collected-amount))}.`})});queued.push(mail.id)}
      return payment;
    });
    // The receipt goes out now rather than waiting for the retry sweep.
    if(queued.length)void this.notifications.deliverQueued(queued).catch(()=>undefined);
    return recorded;
  }
  /** Edits what a customer sees on an order; every change is kept with who made it, when and from where. */
  async editOrder(id:string,dto:EditOrderDto,actor:string,place:string) {
    return this.db.transaction(async m=>{
      const order=await lockedFindOne(m,Order,{id});if(!order)throw new NotFoundException('Order not found');
      if(['completed','cancelled'].includes(order.status))throw new BadRequestException('A completed or cancelled order can no longer be edited');
      const items=await m.getRepository(OrderItem).findBy({orderId:id});
      const specs=items.map(i=>{try{return JSON.parse(i.specification||'{}') as Record<string,string>}catch{return {} as Record<string,string>}});
      const current:Record<string,string>={customerName:order.customerName,customerEmail:order.customerEmail,customerPhone:order.customerPhone,promisedDate:order.promisedDate,customerNote:order.customerNote,salesperson:order.salesperson,fulfilmentMethod:specs.find(s=>s.fulfilmentMethod)?.fulfilmentMethod||'pickup',deliveryAddress:specs.find(s=>s.deliveryAddress)?.deliveryAddress||'',deliveryLandmark:specs.find(s=>s.deliveryLandmark)?.deliveryLandmark||''};
      const next={...current};const changes:Record<string,{from:string;to:string}>={};
      for(const key of Object.keys(current)){const value=(dto as unknown as Record<string,string|undefined>)[key];if(value===undefined)continue;const clean=key==='customerEmail'?value.trim().toLowerCase():value.trim();if(clean!==current[key]){next[key]=clean;changes[key]={from:current[key],to:clean};}}
      if(!Object.keys(changes).length)throw new BadRequestException('Nothing was changed');
      if(next.fulfilmentMethod==='delivery'&&!next.deliveryAddress)throw new BadRequestException('A delivery address is required');
      if(!next.customerEmail&&!next.customerPhone)throw new BadRequestException('Keep a customer email or phone number');
      if(next.customerEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.customerEmail))throw new BadRequestException('Enter a valid email address');
      order.customerName=next.customerName;order.customerEmail=next.customerEmail;order.customerPhone=next.customerPhone;order.promisedDate=next.promisedDate;order.customerNote=next.customerNote;order.salesperson=next.salesperson;order.version+=1;
      await m.getRepository(Order).save(order);
      for(let i=0;i<items.length;i++){const spec={...specs[i],fulfilmentMethod:next.fulfilmentMethod,deliveryAddress:next.deliveryAddress,deliveryLandmark:next.deliveryLandmark};items[i].specification=JSON.stringify(spec);}
      if(items.length)await m.getRepository(OrderItem).save(items);
      await m.getRepository(OrderRevision).save({orderId:id,version:order.version,changes:JSON.stringify(changes),reason:dto.reason.trim(),changedBy:actor,place});
      await m.getRepository(AuditLog).save({actorEmail:actor,action:'order_edited',entity:'order',entityId:id,details:JSON.stringify({changes,reason:dto.reason})});
      return {order,changes};
    });
  }
  async refund(id:string,dto:RecordRefundDto,actor:string) {
    if(!dto.confirmedExternalPayment)throw new BadRequestException('Confirm that the money was refunded outside the app');
    const occurredAt=this.when(dto.occurredAt), policy=await this.policies();
    return this.db.transaction(async m=>{
      const order=await lockedFindOne(m,Order,{id});if(!order)throw new NotFoundException('Order not found');
      const repo=m.getRepository(OrderRefund), existing=await repo.findOneBy({requestKey:dto.requestKey});
      if(existing){if(existing.orderId!==id||existing.amountPesewas!==dto.amountPesewas||existing.method!==dto.method||existing.reason!==dto.reason)throw new BadRequestException('This request key was used for a different refund');return existing;}
      const payments=await m.getRepository(PaymentTransaction).findBy({orderId:id});
      const collected=collectedFor(order,payments);
      if(dto.amountPesewas>collected-(order.refundedPesewas||0))throw new BadRequestException('Refund exceeds recorded payments remaining refundable');
      const refund=await repo.save(repo.create({orderId:id,...dto,recordedBy:actor,occurredAt,policySnapshot:policy.refundPolicy}));
      order.refundedPesewas=(order.refundedPesewas||0)+dto.amountPesewas;order.refundReason=dto.reason;order.refundedAt=occurredAt;order.refundedBy=actor;
      order.paymentStatus=paymentState(order.totalPesewas,collected,order.refundedPesewas);
      if(dto.cancelRemainingWork){
        if(order.status!=='completed')order.status='cancelled';
        const jobs=await m.getRepository(ProductionJob).findBy({orderId:id});
        for(const job of jobs.filter(j=>!['deliver','cancelled'].includes(j.stage))){await m.getRepository(ProductionJobActivity).save({jobId:job.id,orderId:id,jobNumber:job.jobNumber,type:'stage_change',fromStage:job.stage,toStage:'cancelled',actor,note:'Remaining work cancelled when external refund was recorded.'});job.stage='cancelled';await m.getRepository(ProductionJob).save(job);}
      }
      await m.getRepository(Order).save(order);
      await m.getRepository(AuditLog).save({actorEmail:actor,action:'external_refund_recorded',entity:'order',entityId:id,details:JSON.stringify(dto)});
      await m.getRepository(OrderStatusHistory).save({orderId:id,status:order.status,actor,customerVisible:true,note:`Refund of ${ghs(dto.amountPesewas)} recorded. ${dto.reason}`});
      if(order.customerEmail)await m.getRepository(NotificationOutbox).save({orderId:id,channel:'email',recipient:order.customerEmail,template:'order_refunded',payload:JSON.stringify({subject:`Refund recorded · ${order.orderNumber}`,text:`Hello ${order.customerName},\n\nOur administrator recorded an external refund of ${ghs(dto.amountPesewas)} via ${dto.method} on ${occurredAt.toISOString().slice(0,10)}. Reference: ${dto.externalReference}.\n\n${dto.reason}\n\nTotal refunded: ${ghs(order.refundedPesewas)}.`})});
      return refund;
    });
  }
  // A custom-priced item (or a design-review item) leaves an order at
  // requiresReview=true, which blocks payment and release — until this
  // runs, nothing clears that flag. Sets each named item's agreed price,
  // recomputes the order total from every item, and puts the order back on
  // the normal awaiting-payment path.
  async confirmQuote(id:string,dto:ConfirmQuoteDto,actor:string) {
    return this.db.transaction(async m=>{
      const order=await lockedFindOne(m,Order,{id});if(!order)throw new NotFoundException('Order not found');
      // Checking requiresReview alone isn't enough — an admin can cancel a
      // pending_review order directly (customer backed out, etc.) without
      // clearing that flag, and this must not be able to un-cancel it by
      // resetting status back to awaiting_payment underneath that decision.
      if(!order.requiresReview||order.status!=='pending_review')throw new BadRequestException('This order is not awaiting a pricing review');
      const items=m.getRepository(OrderItem);
      const orderItems=await items.findBy({orderId:id});
      for(const line of dto.items){
        const item=orderItems.find(i=>i.id===line.id);
        if(!item)throw new BadRequestException(`Item ${line.id} does not belong to this order`);
        item.unitPricePesewas=line.unitPricePesewas;
        item.totalPesewas=line.unitPricePesewas*item.quantity;
        await items.save(item);
      }
      const refreshed=await items.findBy({orderId:id});
      if(refreshed.some(i=>!i.unitPricePesewas))throw new BadRequestException('Every item needs an agreed price before this order can proceed');
      order.subtotalPesewas=refreshed.reduce((sum,i)=>sum+i.totalPesewas,0);
      order.totalPesewas=order.subtotalPesewas+order.designFeePesewas+order.deliveryFeePesewas;
      order.requiresReview=false;
      order.status='awaiting_payment';
      order.paymentStatus='pending';
      await m.getRepository(Order).save(order);
      await m.getRepository(AuditLog).save({actorEmail:actor,action:'quote_confirmed',entity:'order',entityId:id,details:JSON.stringify(dto)});
      await m.getRepository(OrderStatusHistory).save({orderId:id,status:order.status,actor,customerVisible:true,note:`Pricing confirmed: ${dto.reason}`});
      return order;
    });
  }
  /** Sends the customer their receipt (or invoice) again, with the PDF attached. */
  async emailReceipt(id:string,actor:string) {
    const order=await this.db.getRepository(Order).findOneBy({id});if(!order)throw new NotFoundException('Order not found');
    if(!order.customerEmail)throw new BadRequestException('This customer has no email address on the order');
    const outbox=this.db.getRepository(NotificationOutbox);
    const row=await outbox.save(outbox.create({orderId:id,channel:'email',recipient:order.customerEmail,template:'receipt_resent',payload:JSON.stringify({receiptOrderId:id,subject:`Receipt ${order.orderNumber}`,text:''})}));
    await this.notifications.deliverQueued([row.id]);
    const sent=await outbox.findOneBy({id:row.id});
    await this.db.getRepository(AuditLog).save({actorEmail:actor,action:'receipt_emailed',entity:'order',entityId:id,details:JSON.stringify({to:order.customerEmail,status:sent?.status})});
    if(sent?.status!=='sent')throw new BadRequestException(`The email was not sent: ${sent?.lastError||'try again shortly'}`);
    return {sent:true,to:order.customerEmail};
  }
  async emailQuote(id:string,dto:EmailDto,actor:string) {
    const q=await this.db.getRepository(QuoteRequest).findOneBy({id});if(!q?.email)throw new BadRequestException('This quote has no email address');
    const record=await this.db.transaction(async m=>{const row=await m.getRepository(NotificationOutbox).save({orderId:'',channel:'email',recipient:q.email,template:'quote_reply',payload:JSON.stringify(dto)});q.status='Quoted';await m.getRepository(QuoteRequest).save(q);await m.getRepository(AuditLog).save({actorEmail:actor,action:'quote_email_queued',entity:'quote',entityId:id,details:JSON.stringify({notificationId:row.id})});return row;});
    return {queued:true,id:record.id};
  }
}
@Controller('admin/commerce')
@UseGuards(AuthGuard,PasswordChangedGuard,CsrfGuard)
export class CommerceController {
  constructor(private commerce:CommerceService,private notifications:NotificationService,private receipts:ReceiptService){}
  // Read-only: the order detail screen always fetches this for its refund-policy
  // blurb, so any orders.manage holder needs it too, not just admin.
  @Get('policies') policies(@Req() r:Request){if(r.user!.role!=='admin'&&!r.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.commerce.policies();}
  @Patch('policies') @UseGuards(AccessGuard) @Needs('settings') save(@Body() dto:PolicyDto,@Req() r:Request){return this.commerce.savePolicies(dto,r.user!.email);}
  @Get('orders/:id') detail(@Param('id') id:string,@Req() r:Request){if(!r.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.commerce.detail(id,r.user!.role==='admin');}
  @Get('orders/:id/receipt') async receipt(@Param('id') id:string,@Req() r:Request){if(!r.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.receipts.modelById(id)}
  @Get('orders/:id/receipt.pdf') async receiptPdf(@Param('id') id:string,@Req() r:Request,@Res() res:Response){if(!r.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');const model=await this.receipts.modelById(id);const pdf=await this.receipts.pdf(model);res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${model.number}.pdf"`,'Cache-Control':'private, no-store'});res.send(pdf)}
  @Post('orders/:id/receipt/email') async emailReceipt(@Param('id') id:string,@Req() r:Request){if(!r.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.commerce.emailReceipt(id,r.user!.email)}
  @Post('orders/:id/payments') payment(@Param('id') id:string,@Body() dto:RecordPaymentDto,@Req() r:Request){if(!r.user!.permissions.includes('payments.record'))throw new ForbiddenException('Payment recording permission required');return this.commerce.payment(id,dto,r.user!.email);}
  @Post('orders/:id/refunds') @UseGuards(AccessGuard) @Needs('finance','edit') refund(@Param('id') id:string,@Body() dto:RecordRefundDto,@Req() r:Request){return this.commerce.refund(id,dto,r.user!.email);}
  // Setting an order's price is a financial decision, same tier as recording
  // a payment — not every orders.manage holder, only admin + operations_supervisor.
  @Patch('orders/:id/quote') confirmQuote(@Param('id') id:string,@Body() dto:ConfirmQuoteDto,@Req() r:Request){if(!r.user!.permissions.includes('payments.record'))throw new ForbiddenException('Payment recording permission required');return this.commerce.confirmQuote(id,dto,r.user!.email);}
  @Post('quotes/:id/email') @UseGuards(AccessGuard) @Needs('quotes') email(@Param('id') id:string,@Body() dto:EmailDto,@Req() r:Request){return this.commerce.emailQuote(id,dto,r.user!.email);}
  @Get('notifications') @UseGuards(AccessGuard) @Needs('communications') messages(){return this.notifications.list();}
  @Post('notifications/:id/retry') @UseGuards(AccessGuard) @Needs('communications') retry(@Param('id') id:string){return this.notifications.retry(id);}
}
