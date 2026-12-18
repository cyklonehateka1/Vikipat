import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { atLeast, type Level } from '@vikipat/domain';
import { CreateExpenseDto, UpdateExpenseDto, VoidExpenseDto } from './dto';
import { ExpenseService } from './expense.service';
import { AccessGuard, Needs, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';

const range = (from?: string, to?: string) => {
  const ok = (v?: string): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
  if (!ok(from) || !ok(to) || from > to) throw new BadRequestException('Choose a valid date range');
  return { from, to };
};

@Controller('admin/expenses')
@UseGuards(AuthGuard, PasswordChangedGuard, CsrfGuard)
export class ExpenseController {
  constructor(private readonly expenses: ExpenseService) {}
  private need(req: Request, level: Level = 'view') { if (!atLeast(req.user!.access?.expenses, level)) throw new ForbiddenException('Expense access required'); }
  @Get('meta') meta(@Req() req: Request) { this.need(req); return this.expenses.meta(); }
  @Get('summary') @UseGuards(AccessGuard) @Needs('expenses','edit') summary(@Query('from') from?: string, @Query('to') to?: string) { const r = range(from, to); return this.expenses.summary(r.from, r.to); }
  @Get() list(@Req() req: Request, @Query('from') from?: string, @Query('to') to?: string, @Query('category') category?: string) { this.need(req); const r = range(from, to); return this.expenses.list(r.from, r.to, category || undefined, atLeast(req.user!.access?.expenses, 'edit') ? undefined : req.user!.email); }
  @Post() create(@Req() req: Request, @Body() dto: CreateExpenseDto) { this.need(req, 'create'); return this.expenses.create(dto, req.user!.email); }
  @Patch(':id') @UseGuards(AccessGuard) @Needs('expenses','edit') update(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExpenseDto) { return this.expenses.update(id, dto, req.user!.email); }
  @Post(':id/void') @UseGuards(AccessGuard) @Needs('expenses','edit') void(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidExpenseDto) { return this.expenses.void(id, dto.reason, req.user!.email); }
  @Get(':id/history') @UseGuards(AccessGuard) @Needs('expenses','edit') history(@Param('id', ParseUUIDPipe) id: string) { return this.expenses.history(id); }
}
