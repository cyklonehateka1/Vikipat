import { BadRequestException, ForbiddenException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AddProductionJobNoteDto, CreateGuestOrderDto, StaffOrderDto, CreateOnlineOrderDto, LargeFormatEstimateDto, LogMaterialConsumptionDto, ReleaseOrderDto, RequestTrackingOtpDto, UpdateOrderStatusDto, UpdateProductionJobDto, VerifyTrackingOtpDto } from './dto';
import { CommerceService, EditOrderDto, RecordRefundDto } from './commerce.service';
import { ghs, minimumDeposit } from './finance';
import { MaterialService } from './material.service';
import { OrderService } from './order.service';
import { ReceiptService } from './receipt.service';
import { AccessGuard, Needs, OperationsGuard, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

const trackingCookieSecure=process.env.COOKIE_SECURE==='true';
const trackingCookie={httpOnly:true,sameSite:(trackingCookieSecure?'none':'strict') as 'none'|'strict',secure:trackingCookieSecure,maxAge:20*60*1000,path:'/api/order-tracking'};

const staffSource=(source?:string)=>source==='salesperson'||source==='affiliate'?source:'walk_in';

@Controller()
export class CustomerOrderController {
  constructor(private orders:OrderService,private receipts:ReceiptService){}
  @Get('services/large-format') services(){return this.orders.listRules()}
  @Post('estimates/large-format') @Throttle({default:{limit:30,ttl:60000}}) estimate(@Body() dto:LargeFormatEstimateDto){return this.orders.createPublicEstimate(dto)}
  @Post('orders') @Throttle({default:{limit:10,ttl:60000}}) create(@Body() dto:CreateOnlineOrderDto){return this.orders.createGuest(dto,'online')}
  // The customer's receipt, opened with the signed link from their email or confirmation page.
  @Get('orders/:orderNumber/receipt') @Throttle({default:{limit:30,ttl:60000}}) receipt(@Param('orderNumber') orderNumber:string,@Query('t') token?:string){return this.receipts.modelByLink(orderNumber,token)}
  @Get('orders/:orderNumber/receipt.pdf') @Throttle({default:{limit:20,ttl:60000}}) async receiptPdf(@Param('orderNumber') orderNumber:string,@Query('t') token:string|undefined,@Res() res:Response){const model=await this.receipts.modelByLink(orderNumber,token);const pdf=await this.receipts.pdf(model);res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${model.number}.pdf"`,'Cache-Control':'private, no-store'});res.send(pdf)}
  @Post('order-tracking/request-otp') @Throttle({default:{limit:5,ttl:15*60000}}) requestOtp(@Body() dto:RequestTrackingOtpDto){return this.orders.requestOtp(dto.orderNumber,dto.email)}
  @Post('order-tracking/verify-otp') @Throttle({default:{limit:10,ttl:15*60000}}) async verifyOtp(@Body() dto:VerifyTrackingOtpDto,@Res({passthrough:true}) response:Response){const result=await this.orders.verifyOtp(dto.orderNumber,dto.email,dto.code);response.cookie('order_tracking',result.token,trackingCookie);return{order:result.order}}
  @Get('order-tracking/order') tracked(@Req() request:Request){return this.orders.tracked(request.cookies?.order_tracking)}
  // A customer who has verified by email code downloads their receipt with that session, so no token is put in the address.
  @Get('order-tracking/receipt.pdf') @Throttle({default:{limit:20,ttl:60000}}) async trackedReceiptPdf(@Req() request:Request,@Res() res:Response){const model=await this.receipts.modelById(await this.orders.trackedOrderId(request.cookies?.order_tracking));const pdf=await this.receipts.pdf(model);res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${model.number}.pdf"`,'Cache-Control':'private, no-store'});res.send(pdf)}
  @Post('order-tracking/logout') logout(@Res({passthrough:true}) response:Response){response.clearCookie('order_tracking',{...trackingCookie,maxAge:0});return{success:true}}
}

@Controller('admin/orders')
@UseGuards(AuthGuard,PasswordChangedGuard,CsrfGuard,OperationsGuard)
export class AdminOrderController {
  constructor(private orders:OrderService,private commerce:CommerceService,private materials:MaterialService){}
  @Get() list(@Req() request:Request){if(!request.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.orders.list(request.user!.role==='admin')}
  @Get('production/intake') intake(@Req() request:Request){if(!request.user!.permissions.includes('jobs.release'))throw new ForbiddenException('Job release permission required');return this.orders.listProductionIntake()}
  @Get('production/assignees') assignees(){return this.orders.assignableStaff()}
  @Get('production/jobs') jobs(@Req() request:Request){return this.orders.listProductionJobs(request.user!)}
  @Post('estimate') estimate(@Req() request:Request,@Body() dto:CreateGuestOrderDto){if(!request.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.orders.estimateStaff(dto)}
  @Get('owing') find(@Req() request:Request,@Query('q') q:string){if(!request.user!.permissions.includes('payments.record'))throw new ForbiddenException('Payment recording permission required');return this.orders.findOwing(q||'')}
  @Post() async create(@Req() request:Request,@Body() dto:StaffOrderDto){
    if(!request.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');
    const {payment,payments,...order}=dto;
    const parts=payments?.length?payments:payment?[payment]:[];
    if(parts.length&&!request.user!.permissions.includes('payments.record'))throw new ForbiddenException('Payment recording permission required');
    if(!order.payLater&&!parts.length)throw new BadRequestException('Record a payment, or choose pay later with a vouching employee');
    const created=await this.orders.createGuest(order,staffSource(dto.source),request.user!.email);
    if(!parts.length)return created;
    const total=created.totalPesewas as number;
    const amounts=parts.map(p=>p.amountPesewas??total);
    try{
      const paying=amounts.reduce((a,b)=>a+b,0);
      if(paying>total)throw new BadRequestException('The payments add up to more than the order total');
      if(!order.payLater&&paying<minimumDeposit(total))throw new BadRequestException(`Payments must bring the order to at least 70% paid (${ghs(minimumDeposit(total))})`);
      for(const [i,part] of parts.entries())await this.commerce.payment(String(created.id),{...part,amountPesewas:amounts[i]},request.user!.email,{skipMinimum:true});
      return created;
    }catch(e){return {...created,paymentError:e instanceof Error?e.message:'The payment was not recorded'}}
  }
  @Post(':id/release') release(@Req() request:Request,@Param('id') id:string,@Body() dto:ReleaseOrderDto){if(!request.user!.permissions.includes('jobs.release'))throw new ForbiddenException('Job release permission required');return this.orders.releaseOrderToProduction(id,request.user!.email,undefined,{commandId:dto.commandId,deviceId:dto.deviceId,expectedVersion:dto.expectedVersion})}
  @Patch(':id/edit') edit(@Req() request:Request,@Param('id') id:string,@Body() dto:EditOrderDto){if(!request.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.commerce.editOrder(id,dto,request.user!.email,`${request.ip||''} · ${String(request.headers['user-agent']||'').slice(0,120)}`)}
  @Post(':id/refund') @UseGuards(AccessGuard) @Needs('finance','edit') refund(@Req() request:Request,@Param('id') id:string,@Body() dto:RecordRefundDto){return this.commerce.refund(id,dto,request.user!.email)}
  @Patch(':id/status') @UseGuards(AccessGuard) @Needs('orders','edit') update(@Req() request:Request,@Param('id') id:string,@Body() dto:UpdateOrderStatusDto){return this.orders.updateStatus(id,dto.status,dto.note||'',dto.customerVisible!==false,request.user!.email)}
  @Get('production/jobs/:id/activity') jobActivity(@Req() request:Request,@Param('id') id:string){return this.orders.listProductionJobActivity(id,request.user!)}
  @Post('production/jobs/:id/activity') addJobNote(@Req() request:Request,@Param('id') id:string,@Body() dto:AddProductionJobNoteDto){if(!request.user!.permissions.includes('jobs.note'))throw new ForbiddenException('Job note permission required');return this.orders.addProductionJobNote(id,dto.note,request.user!)}
  @Patch('production/jobs/:id') updateJob(@Req() request:Request,@Param('id') id:string,@Body() dto:UpdateProductionJobDto){return this.orders.updateProductionJob(id,dto,request.user!)}
  @Get('production/jobs/:id/consumption') jobConsumption(@Req() request:Request,@Param('id') id:string){if(!request.user!.permissions.includes('operations.read'))throw new ForbiddenException('Operations access required');return this.materials.forJob(id,request.user!)}
  @Delete('production/jobs/:id/consumption/:lineId') removeConsumption(@Req() request:Request,@Param('id') id:string,@Param('lineId') lineId:string){if(!request.user!.permissions.includes('jobs.note'))throw new ForbiddenException('Job note permission required');return this.materials.removeConsumption(id,lineId,request.user!)}
  @Post('production/jobs/:id/consumption') logConsumption(@Req() request:Request,@Param('id') id:string,@Body() dto:LogMaterialConsumptionDto){if(!request.user!.permissions.includes('jobs.note'))throw new ForbiddenException('Job note permission required');return this.materials.logConsumption(id,dto,request.user!)}
  @Get('flags/custom-priced') @UseGuards(AccessGuard) @Needs('analytics') customPriced(@Query('from') from?:string,@Query('to') to?:string){return this.orders.flagCustomPricedItems(from,to)}
  @Get('flags/late-cancellations') @UseGuards(AccessGuard) @Needs('analytics') lateCancellations(@Query('from') from?:string,@Query('to') to?:string){return this.orders.flagLateCancellations(from,to)}
  @Get('flags/unattended-jobs') @UseGuards(AccessGuard) @Needs('analytics') unattendedJobs(@Query('date') date:string){return this.orders.flagUnattendedJobs(date)}
}
