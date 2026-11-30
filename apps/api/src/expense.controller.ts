import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { CreateExpenseDto, UpdateExpenseDto, VoidExpenseDto } from './dto';
import { ExpenseService } from './expense.service';
import { AdminOnlyGuard, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

const range = (from?: string, to?: string) => {
  const ok = (v?: string): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
  if (!ok(from) || !ok(to) || from > to) throw new BadRequestException('Choose a valid date range');
  return { from, to };
};

@Controller('admin/expenses')
@UseGuards(AuthGuard, PasswordChangedGuard, CsrfGuard, AdminOnlyGuard)
export class ExpenseController {
  constructor(private readonly expenses: ExpenseService) {}
  @Get('meta') meta() { return this.expenses.meta(); }
  @Get('summary') summary(@Query('from') from?: string, @Query('to') to?: string) { const r = range(from, to); return this.expenses.summary(r.from, r.to); }
  @Get() list(@Query('from') from?: string, @Query('to') to?: string, @Query('category') category?: string) { const r = range(from, to); return this.expenses.list(r.from, r.to, category || undefined); }
  @Post() create(@Req() req: Request, @Body() dto: CreateExpenseDto) { return this.expenses.create(dto, req.user!.email); }
  @Patch(':id') update(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExpenseDto) { return this.expenses.update(id, dto, req.user!.email); }
  @Post(':id/void') void(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidExpenseDto) { return this.expenses.void(id, dto.reason, req.user!.email); }
  @Get(':id/history') history(@Param('id', ParseUUIDPipe) id: string) { return this.expenses.history(id); }
}
