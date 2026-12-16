import { Body, Controller, ForbiddenException, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DtfService } from './dtf.service';
import { SecretarialPricingService } from './secretarial.service';
import { SaveDtfPricesDto, SaveSecretarialDiscountDto, SaveSecretarialPricesDto, SetSecretarialPowerDto, SavePullUpPriceDto, UpdateFinishingDto } from './dto';
import { FinishingService } from './finishing.service';
import { PullUpService } from './pullup.service';
import { AdminOnlyGuard, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

// Staff read these to price counter orders; only the admin changes them.
@Controller('admin/pricing')
@UseGuards(AuthGuard, PasswordChangedGuard, CsrfGuard)
export class FinishingController {
  constructor(private readonly finishing: FinishingService, private readonly pullups: PullUpService, private readonly dtf: DtfService, private readonly secretarial: SecretarialPricingService) {}

  private requireOrders(req: Request) {
    if (!req.user!.permissions.includes('orders.manage')) throw new ForbiddenException('Order management permission required');
  }

  @Get('finishing') listFinishing(@Req() req: Request) { this.requireOrders(req); return this.finishing.list(); }
  @Put('finishing/:code') @UseGuards(AdminOnlyGuard) updateFinishing(@Req() req: Request, @Param('code') code: string, @Body() dto: UpdateFinishingDto) { return this.finishing.update(code, dto, req.user!.email); }
  @Get('dtf') listDtf(@Req() req: Request) { this.requireOrders(req); return this.dtf.list(); }
  @Put('dtf') @UseGuards(AdminOnlyGuard) saveDtf(@Req() req: Request, @Body() dto: SaveDtfPricesDto) { return this.dtf.save(dto, req.user!.email); }
  @Get('secretarial') async listSecretarial(@Req() req: Request) { this.requireOrders(req); const [services, settings] = await Promise.all([this.secretarial.list(), this.secretarial.settings()]); return { services, settings }; }
  @Put('secretarial') @UseGuards(AdminOnlyGuard) saveSecretarial(@Req() req: Request, @Body() dto: SaveSecretarialPricesDto) { return this.secretarial.savePrices(dto, req.user!.email); }
  @Put('secretarial/discount') @UseGuards(AdminOnlyGuard) saveSecretarialDiscount(@Req() req: Request, @Body() dto: SaveSecretarialDiscountDto) { return this.secretarial.saveDiscount(dto, req.user!.email); }
  @Put('secretarial/power') setSecretarialPower(@Req() req: Request, @Body() dto: SetSecretarialPowerDto) {
    if (!req.user!.permissions.includes('secretarial.power')) throw new ForbiddenException('Only the secretary or admin can change the power source');
    return this.secretarial.setPower(dto.power, req.user!.email);
  }
  @Get('pullups') listPullUps(@Req() req: Request) { this.requireOrders(req); return this.pullups.list(); }
  @Put('pullups') @UseGuards(AdminOnlyGuard) savePullUp(@Req() req: Request, @Body() dto: SavePullUpPriceDto) { return this.pullups.save(dto, req.user!.email); }
}
