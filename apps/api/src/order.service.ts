import { SecretarialPricingService } from './secretarial.service';
import { releaseProductionJobs } from './production-release';
import { parsePlan, allowedProductionStages, canLeaveProduceStage, permittedProductionStages, type DepartmentCode } from './production-workflow';
import { parseRolls } from './roll-sizes';
import { assertVersion, dedupeCommand, lockedFindOne } from './db';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { createHmac, randomInt, randomUUID } from 'crypto';
import { Between, EntityManager, In, Repository } from 'typeorm';
import { CreateGuestOrderDto, CreateOnlineOrderDto, LargeFormatEstimateDto, OrderLineItemDto, UpdateProductionJobDto } from './dto';
import { User, AttendanceRecord, AuditLog, Department, Estimate, MaterialConsumption, MaterialItem, NotificationOutbox, Order, OrderItem, OrderRefund, OrderStatus, OrderStatusHistory, OrderTrackingOtp, PaymentTransaction, Product, ProductionJob, ProductionJobActivity, ProductionStage, ServicePriceRule, StockActivity } from './entities';
import { NotificationService } from './notification.service';
import { PaymentService } from './payment.service';
import { CustomerService } from './customer.service';
import { canActOnJob, hasPermission, priceBookForSource, type OrderSource, type PriceBookCode } from '@vikipat/domain';
import { calculateLargeFormat, normalizeSize } from '@vikipat/pricing-engine';
import { matchesFixedSize, parseFixedSizes } from './material-sizes';
import { balances, dateOnly, ghs, wholeCedi } from './finance';
import { receiptToken } from './receipt.token';
import { FinishingService } from './finishing.service';
import { PullUpService } from './pullup.service';
import { DtfService } from './dtf.service';
import { isStoredFileUrl } from './storage.service';

const RATE_SEED=[
  ['sav-sticker','SAV / Sticker',210,220,240],['flexy-banner','Flexy / Banner',230,240,260],['oneway-vision','Oneway Vision',590,605,630],
  ['transparent-sav','Transparent SAV',380,390,410],['reflective-sav','Reflective SAV',600,615,650],['blueback','Blueback',380,390,410],
  ['ash-back-pvc','Ash Back / PVC',700,715,730],['white-back','White Back',220,235,260],['flag','Flag',540,550,580],
  ['cutting-sav','Cutting (SAV)',410,420,440],['cutting-tsav','Cutting (TSAV)',580,590,610],['cutting-only','Cutting Only',150,160,180],['photopaper','Photopaper',590,605,610],
] as const;
const DEPARTMENT_SEED=[['large_format','Large Format Jobs'],['customization_branding','Customization & Branding'],['secretarial','Secretarial Service']] as const;
const MATERIAL_STAGES=new Set<ProductionStage>(['print']);
const PUBLIC_STATUS:Record<OrderStatus,string>={pending_review:'Under review',awaiting_payment:'Awaiting payment',paid:'Payment received',artwork_review:'Artwork review',awaiting_proof:'Awaiting your approval',ready_for_production:'Ready for production',in_production:'In production',quality_check:'Quality check',ready:'Ready for pickup',out_for_delivery:'Out for delivery',completed:'Completed',on_hold:'On hold',cancelled:'Cancelled'};

@Injectable()
export class OrderService implements OnApplicationBootstrap {
  constructor(@InjectRepository(ServicePriceRule) private rules:Repository<ServicePriceRule>,@InjectRepository(Estimate) private estimates:Repository<Estimate>,@InjectRepository(Order) private orders:Repository<Order>,@InjectRepository(OrderItem) private items:Repository<OrderItem>,@InjectRepository(Product) private products:Repository<Product>,@InjectRepository(ProductionJob) private jobs:Repository<ProductionJob>,@InjectRepository(ProductionJobActivity) private jobActivity:Repository<ProductionJobActivity>,@InjectRepository(OrderStatusHistory) private history:Repository<OrderStatusHistory>,@InjectRepository(OrderTrackingOtp) private otps:Repository<OrderTrackingOtp>,@InjectRepository(NotificationOutbox) private outbox:Repository<NotificationOutbox>,private jwt:JwtService,private notifications:NotificationService,private payments:PaymentService,private customers:CustomerService,@InjectRepository(OrderRefund) private refunds:Repository<OrderRefund>,@InjectRepository(AttendanceRecord) private attendance:Repository<AttendanceRecord>,@InjectRepository(Department) private departments:Repository<Department>,private finishing:FinishingService,private pullups:PullUpService,private dtf:DtfService,@InjectRepository(User) private users:Repository<User>,private secretarial?:SecretarialPricingService){}
  onApplicationBootstrap(){return this.seed()}
  async seed(){
    for(const [code,name,employee,marketer,walkIn] of RATE_SEED){if(!await this.rules.findOneBy({code}))await this.rules.save(this.rules.create({code,name,material:name,employeeRatePesewas:employee,marketerRatePesewas:marketer,affiliateRatePesewas:Math.round((employee+marketer)/2),walkInRatePesewas:walkIn,onlineRatePesewas:walkIn}))}
    for(const [code,name] of DEPARTMENT_SEED){if(!await this.departments.findOneBy({code}))await this.departments.save(this.departments.create({code,name}))}
  }
  listRules(){return this.rules.find({where:{active:true},order:{name:'ASC'}})}
  async estimate(input:LargeFormatEstimateDto,context:{priceBook:PriceBookCode;allowConfirmedDesignFee:boolean}={priceBook:'online',allowConfirmedDesignFee:false}){
    const dto={...input,...normalizeSize(input.width,input.height,input.unit)};
    const rule=await this.rules.findOneBy({code:dto.serviceCode,active:true}); if(!rule)throw new NotFoundException('Service is unavailable');
    // Materials sold in set sizes only accept one of their listed sizes.
    if(rule.allowCustomSize===false){const sizes=parseFixedSizes(rule.fixedSizes);if(!matchesFixedSize(sizes,dto.width,dto.height,dto.unit))throw new BadRequestException(`${rule.name} only comes in these sizes: ${sizes.map(s=>`${s.label} (${s.width} × ${s.height} ${s.unit})`).join(', ')}.`);}
    let quote;
    try{
      quote=calculateLargeFormat({
        serviceCode:rule.code,
        serviceName:rule.name,
        version:rule.version,
        ratesPesewasPerSqFt:{online:rule.onlineRatePesewas,walk_in:rule.walkInRatePesewas,marketer:rule.marketerRatePesewas,affiliate:rule.affiliateRatePesewas||rule.marketerRatePesewas,employee:rule.employeeRatePesewas},
        designMinimumPesewas:rule.designMinimumPesewas,
        roundingMode:rule.roundingMode,
        roundingStage:'line',
        rolls:parseRolls(rule.rolls),
        finishing:dto.finishing?await this.finishing.rulesFor(rule.code):undefined,
      },{
        width:dto.width,height:dto.height,unit:dto.unit,quantity:dto.quantity,priceBook:context.priceBook,needsDesign:Boolean(dto.needsDesign),
        confirmedDesignFeePesewas:context.allowConfirmedDesignFee?dto.designFeePesewas:undefined,
        finishing:dto.finishing,rollFeet:dto.rollFeet,
      });
    }catch(error){if(error instanceof RangeError)throw new BadRequestException(error.message);throw error}
    return {...quote,name:quote.serviceName,areaSqFt:quote.areaPerPieceSqFt,ratePesewas:quote.ratePesewasPerSqFt,roundingPolicy:quote.roundingMode,designMessage:quote.requiresReview?'Design starts from GH₵100. Final fee is confirmed after review.':null};
  }
  async createPublicEstimate(dto:LargeFormatEstimateDto){
    const quote=await this.estimate(dto,{priceBook:'online',allowConfirmedDesignFee:false});
    // A real checkout involves filling contact details, choosing delivery,
    // and uploading artwork — 30 minutes was tripping genuine customers with
    // "Estimate has expired" at submission. Pricing is always recomputed from
    // the live rate table at order time regardless of this window (see
    // assertEstimateMatches below); this TTL only guards against a rate
    // change happening mid-session, so a few hours is still safe.
    const expiresAt=new Date(Date.now()+4*60*60*1000);
    const record=await this.estimates.save(this.estimates.create({
      publicId:`EST-${randomUUID().replaceAll('-','').slice(0,12).toUpperCase()}`,calculator:quote.calculator,disposition:quote.disposition,
      serviceCode:quote.serviceCode,ruleVersion:quote.ruleVersion,priceBook:quote.priceBook,subtotalPesewas:quote.basePesewas,
      designFeePesewas:quote.designFeePesewas,totalPesewas:quote.totalPesewas,currency:'GHS',fingerprint:quote.fingerprint,
      inputSnapshot:JSON.stringify({serviceCode:dto.serviceCode,width:dto.width,height:dto.height,unit:dto.unit,quantity:dto.quantity,needsDesign:Boolean(dto.needsDesign),finishing:dto.finishing||null}),
      calculationSnapshot:JSON.stringify(quote),expiresAt,
    }));
    return {...quote,estimateId:record.publicId,expiresAt};
  }
  async estimateStaff(dto:CreateGuestOrderDto){
    const priceBook=priceBookForSource(dto.source==='salesperson'||dto.source==='affiliate'?dto.source:'walk_in');
    const lines=[];let requiresReview=false;
    for(const line of dto.items){
      if(line.type==='large_format'){const quote=await this.estimate({...line,serviceCode:line.serviceCode!,width:line.width!,height:line.height!,unit:line.unit!},{priceBook,allowConfirmedDesignFee:true});lines.push({name:quote.name,totalPesewas:quote.totalPesewas});requiresReview ||= quote.requiresReview;}
      else if(line.type==='pullup'){const pullup=await this.pullups.quote(line.pullupMaterial!,line.pullupLevel!,line.pullupSizeCm!);lines.push({name:pullup.name,totalPesewas:pullup.unitPricePesewas*line.quantity});}
      else if(line.type==='dtf'){const d=await this.dtf.quote(line.dtfSize!);lines.push({name:d.name,totalPesewas:d.unitPricePesewas*line.quantity});}
      else if(line.type==='secretarial'){const s=await this.secretarial!.quote(line.secretarialCode!,line.quantity);lines.push({name:s.name,totalPesewas:s.totalPesewas});}
      else if(line.type==='product'){const product=await this.products.findOneBy({id:line.productId!,status:'Active'});if(!product)throw new BadRequestException('Product is unavailable');if(product.stock<line.quantity)throw new BadRequestException(`Only ${product.stock} of ${product.name} in stock`);lines.push({name:product.name,totalPesewas:Math.round(product.price*100)*line.quantity});}
      else {requiresReview ||= !line.unitPricePesewas;lines.push({name:line.name,totalPesewas:(line.unitPricePesewas||0)*line.quantity});}
    }
    return {lines,requiresReview,totalPesewas:wholeCedi(lines.reduce((sum,l)=>sum+l.totalPesewas,0)+(dto.deliveryFeePesewas||0))};
  }
  async createGuest(dto:CreateGuestOrderDto,source:OrderSource='online',takenBy=''){
    if(source==='online'&&(dto as Partial<CreateOnlineOrderDto>).paymentMethod!=='mobile_money')throw new BadRequestException('Select Mobile Money: paymentMethod must be exactly mobile_money');
    dto.customerEmail=(dto.customerEmail||'').trim().toLowerCase();
    if(source==='online'&&!dto.customerEmail)throw new BadRequestException('Email is required for online orders');
    if(!dto.customerEmail&&!dto.customerPhone)throw new BadRequestException('Provide a customer email or phone number');
    if(source==='online'&&(dto.items.some(l=>['custom','customization','secretarial','dtf'].includes(l.type))||dto.deliveryFeePesewas||dto.salesperson))throw new BadRequestException('Staff-only order fields are not accepted online');
    if(source==='online'&&dto.items.some(l=>l.finishing?.cuttingMethod))throw new BadRequestException('Staff-only order fields are not accepted online');
    if(dto.items.some(l=>l.finishing?.cuttingMethod&&!l.finishing.cutting))throw new BadRequestException('Choose cutting before picking a cutting method');
    if(source==='salesperson'&&!dto.salesperson?.trim())throw new BadRequestException('Enter the salesperson responsible for this order');
    if(dto.fulfilmentMethod&&!['pickup','delivery'].includes(dto.fulfilmentMethod))throw new BadRequestException('Choose pickup or delivery');
    if(dto.fulfilmentMethod==='delivery'&&!dto.deliveryAddress?.trim())throw new BadRequestException('A delivery address is required');
    if(dto.artworkOption==='link'&&!/^https?:\/\//.test(dto.artworkLink||''))throw new BadRequestException('Enter a valid artwork link');
    // Uploaded artwork always comes from this app's own /uploads/ endpoint (see
    // AdminService.createQuote for the same rule) — never an arbitrary external host.
    if(dto.artworkUrl)this.assertArtworkUrl(dto.artworkUrl);
    for(const line of dto.items)if(line.artworkUrl)this.assertArtworkUrl(line.artworkUrl);
    if(dto.requestedDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(dto.requestedDate)||!Number.isFinite(Date.parse(dto.requestedDate))||new Date(dto.requestedDate).toISOString().slice(0,10)!==dto.requestedDate))throw new BadRequestException('Enter a valid required date');
    if(dto.website)return{success:true};
    if(source==='online'&&(dto.payLater||dto.voucherEmail))throw new BadRequestException('Staff-only order fields are not accepted online');
    const voucher=dto.payLater?await this.voucher(dto.voucherEmail,takenBy):null;
    const priceBook=priceBookForSource(source); const allowConfirmedDesignFee=source!=='online';
    const orderNumber=await this.uniqueNumber();
    const order=await this.orders.manager.transaction(async manager=>{
      if(dto.requestKey){if(manager.connection.options.type==='postgres')await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))',[dto.requestKey]);const existing=await manager.getRepository(Order).findOneBy({requestKey:dto.requestKey});if(existing)return existing;}
      const products=manager.getRepository(Product); const orders=manager.getRepository(Order);
      const items=manager.getRepository(OrderItem); const stocks=manager.getRepository(StockActivity); const history=manager.getRepository(OrderStatusHistory);
      let subtotalPesewas=0,designFeePesewas=0,requiresReview=false;
      const lines:Partial<OrderItem>[]=[];
      for(const line of dto.items as OrderLineItemDto[]){
        if(line.type==='product'){
          const product=await lockedFindOne(manager,Product,{id:line.productId!,status:'Active'});
          if(!product)throw new BadRequestException('One of the products in your order is no longer available');
          if(product.stock<line.quantity)throw new BadRequestException(`Only ${product.stock} of "${product.name}" left in stock`);
          const unitPricePesewas=Math.round(product.price*100); const totalPesewas=unitPricePesewas*line.quantity;
          const previousStock=product.stock; product.stock-=line.quantity; await products.save(product);
          await stocks.save(stocks.create({productId:product.id,productName:product.name,previousStock,newStock:product.stock,reason:'Order placed',actorEmail:`order:${source}`}));
          subtotalPesewas+=totalPesewas;
          lines.push({kind:'product',productId:product.id,serviceCode:'',name:product.name,quantity:line.quantity,unitPricePesewas,totalPesewas,specification:JSON.stringify({unit:product.unit})});
        }else if(line.type==='dtf'){
          const d=await this.dtf.quote(line.dtfSize!);const total=d.unitPricePesewas*line.quantity;subtotalPesewas+=total;
          lines.push({kind:'dtf',productId:'',serviceCode:'dtf',name:d.name,quantity:line.quantity,unitPricePesewas:d.unitPricePesewas,totalPesewas:total,specification:JSON.stringify({dtfSize:line.dtfSize,needsDesign:false,artworkUrl:line.artworkUrl||'',artworkName:line.artworkName||''})});
        }else if(line.type==='pullup'){
          const pullup=await this.pullups.quote(line.pullupMaterial!,line.pullupLevel!,line.pullupSizeCm!);
          const total=pullup.unitPricePesewas*line.quantity;subtotalPesewas+=total;
          if(line.pullupLevel==='complete'&&(line.artworkUrl||dto.artworkUrl))throw new BadRequestException('Choose one: we design it, or the customer brings their own artwork');
          lines.push({kind:'pullup',productId:'',serviceCode:'pullup',name:pullup.name,quantity:line.quantity,unitPricePesewas:pullup.unitPricePesewas,totalPesewas:total,specification:JSON.stringify({pullup:{material:line.pullupMaterial,level:line.pullupLevel,sizeCm:line.pullupSizeCm},needsDesign:line.pullupLevel==='complete',artworkOption:dto.artworkOption||'',artworkUrl:line.artworkUrl||dto.artworkUrl||'',artworkName:line.artworkName||dto.artworkName||'',artworkLink:dto.artworkLink||'',fulfilmentMethod:dto.fulfilmentMethod||'',deliveryAddress:dto.deliveryAddress||'',deliveryLandmark:dto.deliveryLandmark||''})});
        }else if(line.type==='secretarial'){
          if(line.unitPricePesewas)throw new BadRequestException('Secretarial prices come from the price list');
          const s=await this.secretarial!.quote(line.secretarialCode!,line.quantity);subtotalPesewas+=s.totalPesewas;
          lines.push({kind:'secretarial',productId:'',serviceCode:s.code,name:s.name,quantity:line.quantity,unitPricePesewas:s.unitPricePesewas,totalPesewas:s.totalPesewas,specification:JSON.stringify({description:line.description||'',power:s.power,unit:s.unit,discountPesewas:s.discountPesewas,listTotalPesewas:s.unitPricePesewas*line.quantity})});
        }else if(['custom','customization'].includes(line.type)){
          if(!line.unitPricePesewas)requiresReview=true;
          const total=(line.unitPricePesewas||0)*line.quantity;subtotalPesewas+=total;
          lines.push({kind:line.type,productId:'',serviceCode:line.type,name:line.name!,quantity:line.quantity,unitPricePesewas:line.unitPricePesewas||0,totalPesewas:total,specification:JSON.stringify({description:line.description||'',artworkUrl:line.artworkUrl||'',artworkName:line.artworkName||'',manualQuote:true})});
        }else{
          if(line.needsDesign&&(line.artworkUrl||dto.artworkUrl))throw new BadRequestException('Choose one: we design it, or the customer brings their own artwork');
          const quote=await this.estimate({serviceCode:line.serviceCode!,width:line.width!,height:line.height!,unit:line.unit!,quantity:line.quantity,needsDesign:line.needsDesign,estimateId:line.estimateId,fingerprint:line.fingerprint,designFeePesewas:line.designFeePesewas,finishing:line.finishing,rollFeet:line.rollFeet},{priceBook,allowConfirmedDesignFee});
          await this.assertEstimateMatches(line,quote);
          if(quote.requiresReview)requiresReview=true;
          subtotalPesewas+=quote.basePesewas+quote.finishingPesewas; designFeePesewas+=quote.designFeePesewas;
          lines.push({kind:'large_format',productId:'',serviceCode:quote.serviceCode,name:quote.name,quantity:quote.quantity,unitPricePesewas:Math.round(quote.basePesewas/quote.quantity),totalPesewas:quote.totalPesewas,specification:JSON.stringify({estimateId:line.estimateId||'',width:quote.width,height:quote.height,unit:quote.unit,areaSqFt:quote.areaSqFt,totalAreaSqFt:quote.totalAreaSqFt,rollFeet:quote.rollFeet,rollWidthInches:quote.rollWidthInches,billing:'entered',billedWidthInches:quote.billedWidthInches,ratePesewas:quote.ratePesewas,priceBook:quote.priceBook,ruleVersion:quote.ruleVersion,fingerprint:quote.fingerprint,needsDesign:Boolean(line.needsDesign),finishing:Object.keys(quote.finishing).length?{...quote.finishing,cuttingMethod:line.finishing?.cuttingMethod||''}:undefined,roundingPolicy:quote.roundingPolicy,artworkOption:dto.artworkOption||'',artworkUrl:line.artworkUrl||dto.artworkUrl||'',artworkName:line.artworkName||dto.artworkName||'',artworkLink:dto.artworkLink||'',fulfilmentMethod:dto.fulfilmentMethod||'',deliveryAddress:dto.deliveryAddress||'',deliveryLandmark:dto.deliveryLandmark||''})});
        }
      }
      const rawTotal=subtotalPesewas+designFeePesewas+(dto.deliveryFeePesewas||0);
      const totalPesewas=wholeCedi(rawTotal);
      if(totalPesewas!==rawTotal&&lines.length){lines[lines.length-1].totalPesewas!+=totalPesewas-rawTotal;subtotalPesewas+=totalPesewas-rawTotal}
      if(!Number.isSafeInteger(totalPesewas)||totalPesewas>100000000)throw new BadRequestException('Order total exceeds the supported limit');
      // Roll this order up under the customer's email so repeat buyers form
      // one profile for reporting, whether they came through the storefront
      // or the counter. Inside the transaction: no orphan profiles.
      const customerId=await this.customers.linkOrder(manager,{email:dto.customerEmail,name:dto.customerName,phone:dto.customerPhone,totalPesewas:subtotalPesewas+designFeePesewas});
      const savedOrder=await orders.save(orders.create({orderNumber,source,customerId,requestKey:dto.requestKey||null,salesperson:dto.salesperson||'',takenBy,payLater:Boolean(voucher),voucherEmail:voucher?.email||'',voucherName:voucher?.name||'',deliveryFeePesewas:dto.deliveryFeePesewas||0,customerName:dto.customerName.trim(),customerEmail:dto.customerEmail.trim().toLowerCase(),customerPhone:dto.customerPhone||'',status:requiresReview?'pending_review':'awaiting_payment',paymentStatus:requiresReview?'unpaid':'pending',subtotalPesewas,designFeePesewas,totalPesewas,requiresReview,promisedDate:dto.requestedDate||'',customerNote:this.checkoutNote(dto)}));
      await items.save(lines.map(line=>items.create({...line,orderId:savedOrder.id})));
      await history.save(history.create({orderId:savedOrder.id,status:savedOrder.status,actor:source,customerVisible:true,note:(requiresReview?'We are reviewing the design requirement and final price.':'Your order is ready for payment.')+(source==='online'?' Customer selected Mobile Money.':'')}));
      return savedOrder;
    });
    const payment=source==='online'?await this.payments.initializePaystack(order):null;
    if(payment){order.paymentProvider='paystack';order.paymentReference=payment.reference;await this.orders.save(order)}
    const receipt={subject:`Vikipat order ${orderNumber} received`,text:`Hello ${order.customerName}, your order number is ${orderNumber}. Current status: ${PUBLIC_STATUS[order.status]}.`};
    await this.notifications.queueEmail(order,'order_created',receipt);
    await this.notifications.queueWhatsApp(order,'order_created',receipt);
    await this.notifications.queueSms(order,'order_created',receipt);
    return{id:order.id,orderNumber:order.orderNumber,receiptToken:receiptToken(order.id),status:PUBLIC_STATUS[order.status],paymentStatus:order.paymentStatus,totalPesewas:order.totalPesewas,requiresReview:order.requiresReview,payment:payment?{provider:'paystack',reference:payment.reference,authorizationUrl:payment.authorizationUrl,accessCode:payment.accessCode,providerConfigured:payment.providerConfigured}:null};
  }
  /** The employee answering for a pay-later order: an active staff member, and not the person taking the order. */
  private async voucher(email:string|undefined,takenBy:string){
    const wanted=(email||'').trim().toLowerCase();
    if(!wanted)throw new BadRequestException('Choose the employee who is vouching for this customer');
    if(wanted===takenBy.toLowerCase())throw new BadRequestException('The employee vouching must be someone other than the person taking the order');
    const user=await this.users.findOneBy({email:wanted,isActive:true});
    if(!user)throw new BadRequestException('The employee vouching must be an active staff member');
    return{email:user.email,name:user.name};
  }
  async requestOtp(orderNumber:string,email:string){
    const normalized=email.trim().toLowerCase(); const order=await this.orders.findOneBy({orderNumber,customerEmail:normalized});
    let devOtp:string|undefined;
    if(order){
      // An attacker who exhausts the 5-attempt lockout on an active OTP must not be able to
      // reset it by simply requesting a new one — carry the exhausted state (attempts + the
      // original expiry) forward onto the reissued OTP until it naturally expires.
      const existing=await this.otps.findOne({where:{orderId:order.id,consumed:false},order:{createdAt:'DESC'}});
      const lockedOut=Boolean(existing&&existing.expiresAt.getTime()>=Date.now()&&existing.attempts>=5);
      await this.otps.update({orderId:order.id,consumed:false},{consumed:true});
      const code=String(randomInt(0,1000000)).padStart(6,'0');
      const otp=this.otps.create({orderId:order.id,emailHash:this.hmac(normalized),codeHash:this.hmac(`${order.id}:${code}`),expiresAt:lockedOut?existing!.expiresAt:new Date(Date.now()+10*60*1000),attempts:lockedOut?existing!.attempts:0});
      await this.otps.save(otp);
      await this.notifications.queueEmail(order,'tracking_otp',{subject:`Your Vikipat tracking code`,text:`Your verification code is ${code}. It expires in 10 minutes. Never share this code.`});
      if(process.env.NODE_ENV!=='production'&&process.env.ALLOW_DEV_OTP==='true')devOtp=code;
    }
    else this.hmac(`${orderNumber}:${normalized}:dummy`);
    return{message:'If the order number and email match, a verification code has been sent.',expiresInSeconds:600,...(devOtp?{devOtp}: {})};
  }
  async verifyOtp(orderNumber:string,email:string,code:string){
    const order=await this.orders.findOneBy({orderNumber,customerEmail:email.trim().toLowerCase()}); if(!order)throw new UnauthorizedException('Invalid or expired verification code');
    const otp=await this.otps.findOne({where:{orderId:order.id,consumed:false},order:{createdAt:'DESC'}}); if(!otp||otp.expiresAt.getTime()<Date.now()||otp.attempts>=5)throw new UnauthorizedException('Invalid or expired verification code');
    otp.attempts+=1; if(otp.codeHash!==this.hmac(`${order.id}:${code}`)){await this.otps.save(otp);throw new UnauthorizedException('Invalid or expired verification code')}
    otp.consumed=true;await this.otps.save(otp);const token=await this.jwt.signAsync({orderId:order.id,emailHash:this.hmac(order.customerEmail)},{audience:'vikipat-order-tracking',expiresIn:'20m'});return{token,order:await this.safeOrder(order)};
  }
  private async trackedOrder(token:string|undefined){if(!token)throw new UnauthorizedException('Verification required');try{const p=await this.jwt.verifyAsync<{orderId:string,emailHash:string}>(token,{issuer:'vikipat-api',audience:'vikipat-order-tracking'});const order=await this.orders.findOneBy({id:p.orderId});if(!order||this.hmac(order.customerEmail)!==p.emailHash)throw new UnauthorizedException();return order}catch{throw new UnauthorizedException('Tracking session expired')}}
  async tracked(token:string|undefined){return this.safeOrder(await this.trackedOrder(token))}
  /** The order id for a verified tracking session, so its receipt can be served without a link token. */
  async trackedOrderId(token:string|undefined){return (await this.trackedOrder(token)).id}
  async list(isAdmin=true){
    const rows=await this.orders.find({order:{createdAt:'DESC'},take:250});
    const paid=rows.length?await this.payments.paidFor(rows.map(o=>o.id)):[];
    const owing=rows.map(o=>({...o,...this.owing(o,paid)}));
    return isAdmin?owing:owing.map(o=>({...o,refundedPesewas:0,refundReason:'',refundedAt:null,refundedBy:''}));
  }
  private owing(order:Order,payments:PaymentTransaction[]){const b=balances(order,payments);return{collectedPesewas:b.collectedPesewas,outstandingPesewas:b.outstandingPesewas}}
  /** What customers still owe, for the daily digest. */
  async owedSummary(){
    const rows=await this.orders.find({where:{requiresReview:false}});
    const live=rows.filter(o=>o.status!=='cancelled');
    const paid=live.length?await this.payments.paidFor(live.map(o=>o.id)):[];
    const owing=live.map(o=>({...o,...this.owing(o,paid)})).filter(o=>o.outstandingPesewas>0);
    const sum=(list:typeof owing)=>list.reduce((t,o)=>t+o.outstandingPesewas,0);
    return{count:owing.length,totalPesewas:sum(owing),payLaterPesewas:sum(owing.filter(o=>o.payLater))};
  }
  /** Open balances matching an order number, phone number, email or name, so a customer can come back and pay. */
  async findOwing(query:string){
    const q=query.trim().toLowerCase();
    if(q.length<3)throw new BadRequestException('Enter at least 3 characters');
    const digits=q.replace(/\D/g,'');
    const rows=await this.orders.createQueryBuilder('o').where("o.status != 'cancelled'").andWhere('o.requiresReview = :r',{r:false}).orderBy('o.createdAt','DESC').take(2000).getMany();
    const hits=rows.filter(o=>o.orderNumber.toLowerCase()===q||o.orderNumber.toLowerCase().includes(q)||o.customerName.toLowerCase().includes(q)||o.customerEmail.toLowerCase()===q||(digits.length>=4&&o.customerPhone.replace(/\D/g,'').includes(digits))).slice(0,50);
    const paid=hits.length?await this.payments.paidFor(hits.map(o=>o.id)):[];
    return hits.map(o=>({id:o.id,orderNumber:o.orderNumber,customerName:o.customerName,customerPhone:o.customerPhone,customerEmail:o.customerEmail,totalPesewas:o.totalPesewas,payLater:o.payLater,voucherName:o.voucherName,takenBy:o.takenBy,createdAt:o.createdAt,...this.owing(o,paid)})).filter(o=>o.outstandingPesewas>0);
  }
  /** Delivery and hand-over wait for the balance. */
  private async assertSettled(manager:EntityManager,orderId:string,what:string){
    const order=await lockedFindOne(manager as EntityManager,Order,{id:orderId});
    if(!order||order.status==='cancelled')return;
    const payments=await manager.getRepository(PaymentTransaction).findBy({orderId});
    const {outstandingPesewas}=balances(order,payments);
    if(outstandingPesewas>0)throw new BadRequestException(`${order.orderNumber} still owes ${ghs(outstandingPesewas)}. It cannot be ${what} until it is paid in full.`);
  }
  async listProductionJobs(actor:{role:string;departmentId:string|null;strict:boolean}){
    const jobs=await this.jobs.find({order:{createdAt:'DESC'},take:500});
    const departments=new Map((await this.departments.find()).map(d=>[d.id,{code:d.code as DepartmentCode,name:d.name}]));
    const orderIds=[...new Set(jobs.map(j=>j.orderId))];
    const owed=new Map<string,number>();
    if(orderIds.length){const orders=await this.orders.findBy({id:In(orderIds)});const paid=await this.payments.paidFor(orderIds);for(const o of orders)owed.set(o.id,balances(o,paid).outstandingPesewas)}
    return jobs
      .filter(job=>actor.role==='admin'||canActOnJob(actor,job))
      .map(job=>{const department=departments.get(job.departmentId);return {...job,orderOutstandingPesewas:owed.get(job.orderId)??0,departmentCode:department?.code??'',departmentName:department?.name??'',allowedStages:department?permittedProductionStages(department.code,job.stage,actor.role,parsePlan(job.stagePlan)):[],stagePlan:parsePlan(job.stagePlan)}});
  }
  async assignableStaff(){return (await this.users.find({where:{isActive:true},order:{name:'ASC'}})).map(u=>({email:u.email,name:u.name,role:u.role}))}
  async listProductionIntake(){
    const orders=await this.orders.createQueryBuilder('order')
      .where("order.status NOT IN (:...statuses)",{statuses:['completed','cancelled']})
      .andWhere("(order.paymentStatus IN (:...paid) OR order.payLater = :later OR order.source IN (:...sources))",{paid:['paid','part_paid'],later:true,sources:['walk_in','salesperson','affiliate']})
      .andWhere('NOT EXISTS (SELECT 1 FROM production_jobs job WHERE job."orderId" = CAST(order.id AS text))')
      .orderBy('order.createdAt','DESC').take(250).getMany();
    return orders.map(({id,orderNumber,customerName,source,paymentStatus,status,totalPesewas,version})=>({id,orderNumber,customerName,source,paymentStatus,status,totalPesewas,version}));
  }
  /** Orders created on one calendar day, by channel — for the owner's daily digest. */
  async ordersCreatedOn(date:string){
    date=this.validDate(date);
    const orders=await this.orders.find({where:{createdAt:Between(new Date(`${date}T00:00:00.000Z`),new Date(`${date}T23:59:59.999Z`))}});
    const bySource={online:0,walk_in:0,salesperson:0,affiliate:0} as Record<OrderSource,number>;
    for(const o of orders)bySource[o.source]=(bySource[o.source]||0)+1;
    return{count:orders.length,bySource};
  }
  /** Every custom/manual-quote line item — the only place a human types in a price — for owner review. */
  async flagCustomPricedItems(from?:string,to?:string){
    const items=await this.items.find({where:{kind:In(['custom','customization'])}});
    if(!items.length)return[];
    const orders=await this.orders.find();
    const orderMap=new Map(orders.map(o=>[o.id,o]));
    const fromDate=from?new Date(`${this.validDate(from)}T00:00:00.000Z`):null,toDate=to?new Date(`${this.validDate(to)}T23:59:59.999Z`):null;
    return items.map(item=>({item,order:orderMap.get(item.orderId)}))
      .filter((x):x is{item:typeof items[number];order:Order}=>!!x.order)
      .filter(({order})=>(!fromDate||order.createdAt>=fromDate)&&(!toDate||order.createdAt<=toDate))
      .map(({item,order})=>({orderId:item.orderId,orderNumber:order.orderNumber,customerName:order.customerName,name:item.name,quantity:item.quantity,unitPricePesewas:item.unitPricePesewas,totalPesewas:item.totalPesewas,createdAt:order.createdAt}));
  }
  /** Orders cancelled or refunded after they had already reached production — an ordinary cancellation almost never happens this late. */
  async flagLateCancellations(from?:string,to?:string){
    const REACHED_PRODUCTION:OrderStatus[]=['ready_for_production','in_production','quality_check','ready','out_for_delivery','completed'];
    const [cancelled,refunds,allOrders]=await Promise.all([this.orders.find({where:{status:'cancelled'}}),this.refunds.find(),this.orders.find()]);
    const refundedOrderIds=new Set(refunds.map(r=>r.orderId));
    const candidates=new Map<string,Order>();
    for(const o of cancelled)candidates.set(o.id,o);
    for(const o of allOrders)if(refundedOrderIds.has(o.id))candidates.set(o.id,o);
    const fromDate=from?new Date(`${this.validDate(from)}T00:00:00.000Z`):null,toDate=to?new Date(`${this.validDate(to)}T23:59:59.999Z`):null;
    const results=[];
    for(const order of candidates.values()){
      const history=await this.history.find({where:{orderId:order.id}});
      const triggerTimes:Date[]=[];
      if(order.status==='cancelled'){const row=history.find(h=>h.status==='cancelled');if(row)triggerTimes.push(row.createdAt)}
      for(const r of refunds)if(r.orderId===order.id)triggerTimes.push(r.occurredAt);
      if(!triggerTimes.length)continue;
      const triggerAt=triggerTimes.sort((a,b)=>a.getTime()-b.getTime())[0];
      if(fromDate&&triggerAt<fromDate)continue;
      if(toDate&&triggerAt>toDate)continue;
      const reached=history.filter(h=>REACHED_PRODUCTION.includes(h.status)&&h.createdAt<triggerAt).sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime())[0];
      if(!reached)continue;
      results.push({orderId:order.id,orderNumber:order.orderNumber,customerName:order.customerName,cancelledOrRefundedAt:triggerAt,reachedStage:reached.status,reachedAt:reached.createdAt});
    }
    return results;
  }
  /** Production work logged with nobody clocked in to have done it — a report, never a block. */
  async flagUnattendedJobs(date:string){
    date=this.validDate(date);
    const start=new Date(`${date}T00:00:00.000Z`),end=new Date(`${date}T23:59:59.999Z`);
    const activity=(await this.jobActivity.find({where:{type:'stage_change'}})).filter(a=>a.createdAt>=start&&a.createdAt<=end);
    if(!activity.length)return[];
    const attendance=await this.attendance.find();
    const covered=(at:Date)=>attendance.some(r=>r.clockIn<=at&&(!r.clockOut||r.clockOut>=at));
    const uncovered=activity.filter(a=>!covered(a.createdAt));
    if(!uncovered.length)return[];
    const jobs=await this.jobs.find();
    const jobMap=new Map(jobs.map(j=>[j.id,j]));
    return uncovered.map(a=>({jobId:a.jobId,jobNumber:a.jobNumber,orderNumber:jobMap.get(a.jobId)?.orderNumber||'',occurredAt:a.createdAt,note:a.note}));
  }
  async listProductionJobActivity(jobId:string,actor:{role:string;departmentId:string|null;strict:boolean}){
    const job=await this.jobs.findOneBy({id:jobId});if(!job)throw new NotFoundException('Production job not found');
    if(actor.role!=='admin'&&!canActOnJob(actor,job))throw new ForbiddenException('This job belongs to another department');
    return this.jobActivity.find({where:{jobId},order:{createdAt:'DESC'},take:100});
  }
  async addProductionJobNote(jobId:string,note:string,actor:{email:string;role:string;departmentId:string|null;strict:boolean}){
    const job=await this.jobs.findOneBy({id:jobId});if(!job)throw new NotFoundException('Production job not found');
    if(actor.role!=='admin'&&!canActOnJob(actor,job))throw new ForbiddenException('This job belongs to another department');
    return this.jobActivity.save(this.jobActivity.create({jobId:job.id,orderId:job.orderId,jobNumber:job.jobNumber,type:'note',note:note.trim(),actor:actor.email}));
  }
  /**
   * The money itself is moved by an admin outside this system (Paystack
   * dashboard, MoMo reversal, cash back over the counter). This records that
   * it happened, so the order, the customer's lifetime value and the finance
   * reports all agree with reality.
   *
   * Partial refunds are supported and cumulative; the total can never exceed
   * what the customer actually paid.
   */
  async updateStatus(id:string,status:OrderStatus,note:string,customerVisible:boolean,actor:string){const order=await this.orders.findOneBy({id});if(!order)throw new NotFoundException('Order not found');if(status==='paid'&&order.paymentStatus!=='paid')throw new BadRequestException('Record a payment before marking an order paid');if(order.status==='cancelled'&&status!=='cancelled')throw new BadRequestException('Cancelled orders cannot be reopened here');if(['out_for_delivery','completed'].includes(status))await this.assertSettled(this.orders.manager,id,'delivered');order.status=status;await this.orders.save(order);await this.history.save(this.history.create({orderId:id,status,note,actor,customerVisible}));if(customerVisible){const payload={subject:`Vikipat order ${order.orderNumber}: ${PUBLIC_STATUS[status]}`,text:`Hello ${order.customerName}, your order ${order.orderNumber} is now ${PUBLIC_STATUS[status]}.${note?` ${note}`:''}`};await this.notifications.queueEmail(order,'order_status',payload);await this.notifications.queueWhatsApp(order,'order_status',payload)}return order}
  async updateProductionJob(id:string,dto:UpdateProductionJobDto,actor:{email:string;role:string;departmentId:string|null;strict:boolean}){
    const result=await this.jobs.manager.transaction(async manager=>{
      const run=async()=>{
      const jobs=manager.getRepository(ProductionJob);
      const job=await lockedFindOne(manager,ProductionJob,{id});
      if(!job)throw new NotFoundException('Production job not found');
      const department=await manager.getRepository(Department).findOne({where:{id:job.departmentId}});
      if(!department)throw new NotFoundException('Job department not found');
      if(actor.role!=='admin'&&!canActOnJob(actor,job))throw new ForbiddenException('This job belongs to another department');
      const departmentCode=department.code as DepartmentCode;
      assertVersion(job.version,dto.expectedVersion);
      const previousStage=job.stage;
      let targetStage:ProductionStage;
      if(dto.approvalGate){
        if(dto.stage!==undefined&&dto.stage!==job.stage)throw new BadRequestException('An approval decision cannot also change the stage');
        const gateStage=dto.approvalGate==='internal'?'internal_review':'client_review';
        if(job.stage!==gateStage)throw new BadRequestException(`This job is not at ${gateStage}`);
        if(dto.approved){
          if(dto.approvalGate==='internal')job.internalApprovalStatus='approved';else job.clientApprovalStatus='approved';
          const forward=allowedProductionStages(departmentCode,job.stage,parsePlan(job.stagePlan)).find(stage=>stage!==job.stage&&stage!=='design'&&stage!=='blocked'&&stage!=='cancelled');
          targetStage=forward??job.stage;
        }else{
          if(dto.approvalGate==='internal')job.internalApprovalStatus='pending';else job.clientApprovalStatus='pending';
          targetStage='design';
        }
      }else{
        if(dto.stage===undefined)throw new BadRequestException('A stage is required');
        targetStage=dto.stage;
        if(!allowedProductionStages(departmentCode,previousStage,parsePlan(job.stagePlan)).includes(targetStage))throw new BadRequestException(`Cannot move production job from ${previousStage} to ${targetStage}. Refresh the job and choose an allowed stage.`);
        if(!permittedProductionStages(departmentCode,previousStage,actor.role,parsePlan(job.stagePlan)).includes(targetStage))throw new ForbiddenException('Your role cannot make this stage change');
        if(targetStage==='deliver'&&previousStage!==targetStage)await this.assertSettled(manager,job.orderId,'delivered');
        if(dto.technique!==undefined||dto.checklist!==undefined){
          const spec=JSON.parse(job.specification||'{}') as {checklist?:Record<string,boolean>;[key:string]:unknown};
          if(dto.technique!==undefined)job.technique=dto.technique;
          if(dto.checklist!==undefined)spec.checklist={...spec.checklist,...dto.checklist};
          job.specification=JSON.stringify(spec);
        }
        if(previousStage==='produce'&&targetStage==='deliver'){
          const spec=JSON.parse(job.specification||'{}') as {checklist?:Record<string,boolean>};
          if(!canLeaveProduceStage(job.technique,spec.checklist??{}))throw new BadRequestException('Cannot leave produce with an incomplete checklist');
        }
        if(MATERIAL_STAGES.has(previousStage)&&targetStage!=='blocked'&&targetStage!=='cancelled'&&!await manager.getRepository(MaterialConsumption).existsBy({jobId:job.id}))throw new BadRequestException('Record the materials used on this job before it leaves production');
        // Leaving an approval gate via a plain stage move keeps the status
        // columns in sync with what the permission check already proved —
        // only the gate's own resolver (checked above) can make this move.
        if(previousStage==='internal_review')job.internalApprovalStatus=targetStage==='design'?'pending':'approved';
        if(previousStage==='client_review')job.clientApprovalStatus=targetStage==='design'?'pending':'approved';
      }
      if(dto.cuttingMethod!==undefined){
        if(actor.role!=='admin'&&!hasPermission(actor.role,'jobs.note'))throw new ForbiddenException('Job note permission required');
        const spec=JSON.parse(job.specification||'{}') as {finishing?:{cutting?:{pesewas:number};cuttingMethod?:string};[key:string]:unknown};
        if(!spec.finishing?.cutting)throw new BadRequestException('This job does not include cutting');
        spec.finishing.cuttingMethod=dto.cuttingMethod;
        job.specification=JSON.stringify(spec);
      }
      if(((dto.assignedTo!==undefined&&dto.assignedTo!==job.assignedTo)||(dto.dueDate!==undefined&&dto.dueDate!==job.dueDate))&&!hasPermission(actor.role,'jobs.assign'))throw new ForbiddenException('Job assignment permission required');
      if(dto.assignedTo&&dto.assignedTo!==job.assignedTo&&!await manager.getRepository(User).existsBy({email:dto.assignedTo,isActive:true}))throw new BadRequestException('Assign the job to an active staff member');
      if(dto.internalNote!==undefined&&dto.internalNote!==job.internalNote&&!hasPermission(actor.role,'jobs.note'))throw new ForbiddenException('Job note permission required');
      const stageChanged=previousStage!==targetStage;
      job.stage=targetStage;
      job.assignedTo=dto.assignedTo??job.assignedTo;
      job.dueDate=dto.dueDate??job.dueDate;
      job.internalNote=dto.internalNote??job.internalNote;
      job.version+=1;
      await jobs.save(job);
      await manager.getRepository(ProductionJobActivity).save({
        jobId:job.id,orderId:job.orderId,jobNumber:job.jobNumber,
        type:stageChanged?'stage_change':'assignment',fromStage:previousStage,toStage:job.stage,
        note:dto.internalNote||'',actor:actor.email,
      });
      const status=stageChanged?this.orderStatusForStage(job.stage):null;
      if(!status)return {job,notification:null};
      const orders=manager.getRepository(Order);
      const order=await lockedFindOne(manager,Order,{id:job.orderId});
      if(!order)throw new NotFoundException('Order not found');
      if(order.status===status)return {job,notification:null};
      order.status=status;
      await orders.save(order);
      // Customer messages use only public status text, never staff notes or assignments.
      const note=`Your order is now ${PUBLIC_STATUS[status]}.`;
      await manager.getRepository(OrderStatusHistory).save({orderId:order.id,status,note,actor:actor.email,customerVisible:true});
      return {job,notification:{order,payload:{subject:`Vikipat order ${order.orderNumber}: ${PUBLIC_STATUS[status]}`,text:`Hello ${order.customerName}, ${note}`}}};
      };
      return dto.commandId?dedupeCommand(manager,dto.commandId,dto.deviceId||'',actor.email,run):run();
    });
    if(result.notification){
      const {order,payload}=result.notification;
      await this.notifications.queueEmail(order,'order_status',payload);
      await this.notifications.queueWhatsApp(order,'order_status',payload);
      await this.notifications.queueSms(order,'order_status',payload);
    }
    return result.job;
  }

  async releaseOrderToProduction(orderId:string,actor='system',override?:{reason:string},sync?:{commandId?:string,deviceId?:string,expectedVersion?:number}){
    const result=await this.orders.manager.transaction(async manager=>{
      const run=async()=>{
        const order=await lockedFindOne(manager,Order,{id:orderId});
        if(!order)throw new NotFoundException('Order not found');
        assertVersion(order.version,sync?.expectedVersion);
        const released=await releaseProductionJobs(manager,orderId,actor,override);
        // Re-fetch: releaseProductionJobs saved its own copy, so `order` is stale.
        const orders=manager.getRepository(Order);
        const updated=await orders.findOne({where:{id:orderId}});
        if(!updated)throw new NotFoundException('Order not found');
        updated.version+=1;
        await orders.save(updated);
        return {jobs:released.jobs,notificationIds:released.notificationIds,version:updated.version};
      };
      return sync?.commandId?dedupeCommand(manager,sync.commandId,sync.deviceId||'',actor,run):run();
    });
    // Existing outbox records are committed with the jobs; retries do not queue them again.
    await this.notifications.deliverQueued(result.notificationIds);
    return {jobs:result.jobs,version:result.version};
  }
  private async safeOrder(order:Order){const items=await this.items.findBy({orderId:order.id});const history=await this.history.find({where:{orderId:order.id,customerVisible:true},order:{createdAt:'ASC'}});return{orderNumber:order.orderNumber,customerName:order.customerName,status:PUBLIC_STATUS[order.status],paymentStatus:order.paymentStatus,totalPesewas:order.totalPesewas,promisedDate:order.promisedDate,createdAt:order.createdAt,updatedAt:order.updatedAt,items:items.map(i=>({name:i.name,quantity:i.quantity,totalPesewas:i.totalPesewas,specification:JSON.parse(i.specification)})),timeline:history.map(h=>({status:PUBLIC_STATUS[h.status],note:h.note,createdAt:h.createdAt}))}}
  private assertArtworkUrl(url:string){if(!isStoredFileUrl(url))throw new BadRequestException('Invalid artwork URL: remove the file and upload it again')}
  private hmac(value:string){return createHmac('sha256',process.env.TRACKING_OTP_SECRET||process.env.JWT_SECRET||'development-only').update(value).digest('hex')}
  /**
   * Per-sq-ft rates change rarely, so this is a lightweight "did the rate
   * actually change" check, not a time-based expiry. The fingerprint is
   * deterministic from the job spec plus the currently-published rule
   * version, so it only ever mismatches when an admin republishes pricing
   * between the customer viewing a quote and checking out — a real, rare
   * event worth catching. There is no estimateId lookup or TTL here: the
   * order's price is always the fresh number computed just above in
   * createGuest, this only decides whether to warn the customer it moved.
   */
  private assertEstimateMatches(input:{fingerprint?:string},quote:Awaited<ReturnType<OrderService['estimate']>>){
    if(input.fingerprint&&input.fingerprint!==quote.fingerprint)throw new BadRequestException('Estimate has changed. Please refresh the quote and try again.');
  }
  // Same try/catch-to-BadRequestException shape already used by AnalyticsService/PeopleService for dateOnly().
  private validDate(value:string){try{return dateOnly(value)}catch{throw new BadRequestException('Enter a valid calendar date')}}
  private checkoutNote(dto:CreateGuestOrderDto){
    return [
      dto.customerNote?.trim()||'',
      dto.fulfilmentMethod?`Fulfilment: ${dto.fulfilmentMethod}`:'',
      dto.deliveryAddress?`Delivery address: ${dto.deliveryAddress}`:'',
      dto.deliveryLandmark?`Delivery landmark: ${dto.deliveryLandmark}`:'',
      dto.requestedDate?`Requested date: ${dto.requestedDate}`:'',
      dto.artworkOption?`Artwork option: ${dto.artworkOption}`:'',
      dto.artworkUrl?`Artwork upload: ${dto.artworkUrl}${dto.artworkName?` (${dto.artworkName})`:''}`:'',
      dto.artworkLink?`Artwork link: ${dto.artworkLink}`:'',
    ].filter(Boolean).join('\n');
  }
  private orderStatusForStage(stage:ProductionStage):OrderStatus|null{
    const map:Partial<Record<ProductionStage,OrderStatus>>={design:'artwork_review',internal_review:'artwork_review',client_review:'awaiting_proof',convert:'ready_for_production',print:'in_production',finishing:'in_production',produce:'in_production',in_progress:'in_production',deliver:'completed',blocked:'on_hold',cancelled:'cancelled'};
    return map[stage]||null;
  }
  private async uniqueNumber(){for(let i=0;i<10;i++){const value=`VP-${randomUUID().replaceAll('-','').slice(0,8).toUpperCase()}`;if(!await this.orders.existsBy({orderNumber:value}))return value}throw new BadRequestException('Could not create order number')}
}
