import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { STAFF_ROLES } from '@vikipat/domain';
import { AdminOnlyGuard, AuthGuard, CsrfGuard, PasswordChangedGuard } from './security';
import { CreateStaffDto, ResetTemporaryPasswordDto, UpdateStaffDto } from './staff.dto';
import { StaffService } from './staff.service';
import { Department } from './entities';

@Controller('admin/staff')
@UseGuards(AuthGuard, PasswordChangedGuard, CsrfGuard, AdminOnlyGuard)
export class StaffController {
  constructor(private staff: StaffService, @InjectRepository(Department) private departments: Repository<Department>) {}
  @Get() async list() { return {staff: await this.staff.list(), roles: STAFF_ROLES, departments: await this.departments.find()}; }
  @Post() create(@Body() dto: CreateStaffDto, @Req() request: Request) { return this.staff.create(dto, request.user!.email); }
  @Post(':id/password') resetPassword(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ResetTemporaryPasswordDto, @Req() request: Request) { return this.staff.resetTemporaryPassword(id, dto.temporaryPassword, request.user!.email); }
  @Patch(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffDto, @Req() request: Request) { return this.staff.update(id, dto, request.user!.id, request.user!.email); }
}
