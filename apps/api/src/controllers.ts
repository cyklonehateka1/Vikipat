import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { AdminService } from './admin.service';
import { AuthService } from './auth.service';
import { MaterialService } from './material.service';
import { PricingAdminService } from './pricing-admin.service';
import { PullUpService } from './pullup.service';
import { StorageService } from './storage.service';
import { RecordMaterialPurchaseDto,AddMaterialRollsDto,AdjustMaterialStockDto,CountRollDto, AdjustStockDto, ChangePasswordDto, CreateMaterialItemDto, CreateProductDto, CreateQuoteDto, LoginDto, RecordPhysicalCountDto, RequestPasswordResetDto, ResetPasswordDto, UpdateMaterialItemDto, UpdateProductDto, UpdateQuoteStatusDto, UpdateSettingsDto } from './dto';
import { atLeast } from '@vikipat/domain';
import { AccessGuard, AdminOnlyGuard, Needs, AuthGuard, CsrfGuard, OperationsGuard, PasswordChangedGuard } from './security';
const cookieSecure=process.env.COOKIE_SECURE==='true';
const cookieOptions={httpOnly:true,sameSite:(cookieSecure?'none':'strict') as 'none'|'strict',secure:cookieSecure,maxAge:8*60*60*1000,path:'/'};
// Files are held in memory only long enough to forward them to R2; nothing
// is written to the container's disk, which does not survive a redeploy.
const imageUpload={storage:memoryStorage(),limits:{fileSize:5*1024*1024,files:1}};
const staffUpload={storage:memoryStorage(),limits:{fileSize:50*1024*1024,files:1}};
const artworkUpload={storage:memoryStorage(),limits:{fileSize:10*1024*1024,files:1}};

@Controller('auth') export class AuthController {
  constructor(private auth:AuthService){}
  @Post('login') @Throttle({default:{limit:5,ttl:60000}}) async login(@Body() dto:LoginDto,@Res({passthrough:true}) response:Response){const result=await this.auth.login(dto.email,dto.password);response.cookie('admin_session',result.token,cookieOptions);return{csrfToken:result.csrf,user:result.user}}
  @Get('me') @UseGuards(AuthGuard) me(@Req() request:Request){const user=request.user!;return{csrfToken:user.csrf,user:{email:user.email,role:user.role,mustChangePassword:user.mustChangePassword,name:user.name,permissions:user.permissions,access:user.access}}}
  @Post('logout') @UseGuards(AuthGuard,CsrfGuard) logout(@Res({passthrough:true}) response:Response){response.clearCookie('admin_session',{...cookieOptions,maxAge:0});return{success:true}}
  @Post('forgot-password') @Throttle({default:{limit:5,ttl:15*60000}}) forgotPassword(@Body() dto:RequestPasswordResetDto,@Req() request:Request){return this.auth.requestPasswordReset(dto.email,request.ip||'')}
  @Post('reset-password') @Throttle({default:{limit:5,ttl:15*60000}}) resetPassword(@Body() dto:ResetPasswordDto){return this.auth.resetPassword(dto.token,dto.newPassword)}
  @Post('change-password') @UseGuards(AuthGuard,CsrfGuard) async changePassword(@Req() request:Request,@Body() dto:ChangePasswordDto,@Res({passthrough:true}) response:Response){const result=await this.auth.changePassword(request.user!.id,request.user!.email,dto.currentPassword,dto.newPassword);response.clearCookie('admin_session',{...cookieOptions,maxAge:0});return result}
}

@Controller('admin') @UseGuards(AuthGuard,PasswordChangedGuard,CsrfGuard) export class AdminController {
  constructor(private admin:AdminService,private storage:StorageService,private materials:MaterialService){}
  // Read-only: also used by staff picking shop-product line items for a counter order.
  @Get('products') products(@Req() req:Request,@Query('q') q?:string){if(req.user!.role!=='admin'&&!req.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.admin.list(q)}
  @Get('products/:id') product(@Req() req:Request,@Param('id') id:string){if(req.user!.role!=='admin'&&!req.user!.permissions.includes('orders.manage'))throw new ForbiddenException('Order management permission required');return this.admin.one(id)}
  @Post('products') @UseGuards(AccessGuard) @Needs('products') create(@Req() req:Request,@Body() dto:CreateProductDto){return this.admin.create(dto,req.user!.email)}
  @Patch('products/:id') @UseGuards(AccessGuard) @Needs('products') update(@Req() req:Request,@Param('id') id:string,@Body() dto:UpdateProductDto){return this.admin.update(id,dto,req.user!.email)}
  @Delete('products/:id') @UseGuards(AccessGuard) @Needs('products') remove(@Req() req:Request,@Param('id') id:string){return this.admin.remove(id,req.user!.email)}
  @Post('products/:id/stock') @UseGuards(AccessGuard) @Needs('products') adjust(@Req() req:Request,@Param('id') id:string,@Body() dto:AdjustStockDto){return this.admin.adjust(id,dto,req.user!.email)}
  @Post('products/:id/count') @UseGuards(AccessGuard) @Needs('products') recordProductCount(@Req() req:Request,@Param('id',ParseUUIDPipe) id:string,@Body() dto:RecordPhysicalCountDto){return this.materials.recordPhysicalCount('product',id,dto.measuredQuantity,req.user!.email,dto.note,{commandId:dto.commandId!,deviceId:dto.deviceId!,expectedVersion:dto.expectedVersion})}
  @Get('stock-activity') @UseGuards(AccessGuard) @Needs('products') stock(){return this.admin.stockActivity()}
  @Get('dashboard') @UseGuards(AccessGuard) @Needs('overview') dashboard(){return this.admin.summary()}
  @Get('insights') @UseGuards(AccessGuard) @Needs('overview') insights(){return this.admin.insights()}
  @Get('activity') activity(@Req() req:Request,@Query('entity') entity?:string,@Query('entityId') entityId?:string){const user=req.user!;if(!atLeast(user.access?.activity,'view')&&!(entity==='customer'&&entityId&&user.permissions.includes('customers.read')))throw new ForbiddenException('Audit trail access required');return this.admin.activity({entity,entityId})}
  @Get('settings') @UseGuards(AccessGuard) @Needs('settings') async settings(){return {...await this.admin.getSettings(),smsConfigured:Boolean(process.env.SMS_API_KEY)}}
  @Patch('settings') @UseGuards(AccessGuard) @Needs('settings') async updateSettings(@Req() req:Request,@Body() dto:UpdateSettingsDto){return {...await this.admin.updateSettings(dto,req.user!.email),smsConfigured:Boolean(process.env.SMS_API_KEY)}}
  @Get('quotes') quotes(@Req() req:Request){if(!req.user!.permissions.includes('quotes.read'))throw new ForbiddenException('Quote access required');return this.admin.listQuotes()}
  @Patch('quotes/:id/status') updateQuote(@Req() req:Request,@Param('id') id:string,@Body() dto:UpdateQuoteStatusDto){const p=req.user!.permissions;if(!p.includes('quotes.manage')&&!(p.includes('quotes.read')&&dto.status==='Contacted'))throw new ForbiddenException('Your role cannot set this quote status');return this.admin.updateQuoteStatus(id,dto.status,req.user!.email)}
  @Post('media/artwork') @UseInterceptors(FileInterceptor('file',staffUpload)) uploadArtwork(@UploadedFile() file:Express.Multer.File){if(!file)throw new BadRequestException('Choose a file to upload');return this.storage.upload(file,{prefix:'artwork',kind:'staff'})}
  @Post('media') @UseGuards(AccessGuard) @Needs('products') @UseInterceptors(FileInterceptor('file',imageUpload)) upload(@UploadedFile() file:Express.Multer.File){if(!file)throw new BadRequestException('A valid JPG, PNG or WebP image is required');return this.storage.upload(file,{prefix:'catalogue',kind:'image'})}
}

// list/one are read by any operations staff (the job panel's material picker needs them);
// create/update/adjust stay admin-only, same split as AdminOrderController's own routes.
@Controller('admin/materials') @UseGuards(AuthGuard,PasswordChangedGuard,CsrfGuard,OperationsGuard) export class MaterialController {
  constructor(private materials:MaterialService){}
  @Get() list(){return this.materials.list()}
  @Get('reconciliation') @UseGuards(AccessGuard) @Needs('materials') reconciliation(@Query('from') from:string,@Query('to') to:string){return this.materials.reconciliation(from,to)}
  @Get('flags/shortfalls') @UseGuards(AccessGuard) @Needs('materials') shortfalls(@Query('from') from:string,@Query('to') to:string){return this.materials.flagShortfalls(from,to)}
  @Get('usage-report') @UseGuards(AccessGuard) @Needs('materials') usageReport(@Query('from') from:string,@Query('to') to:string){return this.materials.usageReport(from,to)}
  @Get('purchases') @UseGuards(AccessGuard) @Needs('materials') purchases(@Query('from') from:string,@Query('to') to:string){return this.materials.purchaseReport(from,to)}
  @Post(':id/purchases') @UseGuards(AccessGuard) @Needs('materials') recordPurchase(@Req() req:Request,@Param('id',ParseUUIDPipe) id:string,@Body() dto:RecordMaterialPurchaseDto){return this.materials.recordPurchase(id,dto,req.user!.email)}
  @Get(':id') one(@Param('id') id:string){return this.materials.one(id)}
  @Post() @UseGuards(AccessGuard) @Needs('materials') create(@Req() req:Request,@Body() dto:CreateMaterialItemDto){return this.materials.create(dto,req.user!.email)}
  @Patch(':id') @UseGuards(AccessGuard) @Needs('materials') update(@Req() req:Request,@Param('id') id:string,@Body() dto:UpdateMaterialItemDto){return this.materials.update(id,dto,req.user!.email)}
  @Post(':id/rolls') @UseGuards(AccessGuard) @Needs('materials') addRolls(@Req() req:Request,@Param('id',ParseUUIDPipe) id:string,@Body() dto:AddMaterialRollsDto){return this.materials.addRolls(id,dto,req.user!.email)}
  @Post('rolls/:rollId/count') @UseGuards(AccessGuard) @Needs('materials') countRoll(@Req() req:Request,@Param('rollId',ParseUUIDPipe) rollId:string,@Body() dto:CountRollDto){return this.materials.countRoll(rollId,dto,req.user!.email)}
  @Post(':id/stock') @UseGuards(AccessGuard) @Needs('materials') adjust(@Req() req:Request,@Param('id') id:string,@Body() dto:AdjustMaterialStockDto){return this.materials.adjust(id,dto,req.user!.email)}
  @Post(':id/count') @UseGuards(AccessGuard) @Needs('materials') recordCount(@Req() req:Request,@Param('id',ParseUUIDPipe) id:string,@Body() dto:RecordPhysicalCountDto){return this.materials.recordPhysicalCount('material_item',id,dto.measuredQuantity,req.user!.email,dto.note,{commandId:dto.commandId!,deviceId:dto.deviceId!,expectedVersion:dto.expectedVersion})}
}

@Controller('quotes') export class QuoteController {
  constructor(private admin:AdminService,private storage:StorageService){}
  @Post() @Throttle({default:{limit:8,ttl:60000}}) create(@Body() dto:CreateQuoteDto){return this.admin.createQuote(dto)}
  @Post('media') @Throttle({default:{limit:5,ttl:60000}}) @UseInterceptors(FileInterceptor('file',artworkUpload)) upload(@UploadedFile() file:Express.Multer.File){if(!file)throw new BadRequestException('A valid artwork file is required');return this.storage.upload(file,{prefix:'artwork',kind:'artwork'})}
}

@Controller('health') export class HealthController {
  @Get() check(){return{status:'ok',timestamp:new Date().toISOString()}}
}

@Controller('catalog') export class CatalogController {
  constructor(private admin:AdminService,private pricing:PricingAdminService,private pullups:PullUpService){}
  @Get() catalog(){return this.admin.publicCatalog()}
  @Get('products/:id') product(@Param('id') id:string){return this.admin.publicProduct(id)}
  @Get('print-materials') printMaterials(){return this.pricing.publicMaterials()}
  @Get('pullups') pullUpPrices(){return this.pullups.available()}
}
