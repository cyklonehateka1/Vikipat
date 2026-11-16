import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';
import { FinanceVisibilityService } from './finance-visibility.service';

@Controller('admin')
@UseGuards(AuthGuard, PasswordChangedGuard, CsrfGuard)
export class FinanceVisibilityController {
  constructor(private financeVisibility: FinanceVisibilityService) {}
  @Get('finance-summary') summary(@Req() request: Request) { return this.financeVisibility.departmentSummary(request.user!); }
}
