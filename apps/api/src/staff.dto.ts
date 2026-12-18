import { IsBoolean, IsEmail, IsIn, IsObject, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';
import { STAFF_ROLES, StaffRole } from '@vikipat/domain';

export class CreateStaffDto {
  @IsEmail() @Length(3,254) email!: string;
  @IsString() @Length(2,120) @Matches(/\S/) name!: string;
  @IsIn(STAFF_ROLES) role!: StaffRole;
  @IsString() @Length(12,72) temporaryPassword!: string;
  @IsUUID() departmentId!: string;
  @IsBoolean() strict!: boolean;
  @ValidateIf(o => o.financeWindowDays !== undefined && o.financeWindowDays !== null) @IsIn([7, 30]) financeWindowDays?: number;
}
export class ResetTemporaryPasswordDto {
  @IsString() @Length(12,72) temporaryPassword!: string;
}
export class UpdateStaffDto {
  @IsIn(STAFF_ROLES) role!: StaffRole;
  @IsBoolean() isActive!: boolean;
  @IsUUID() departmentId!: string;
  @IsBoolean() strict!: boolean;
  @IsOptional() @ValidateIf(o => o.financeWindowDays !== undefined && o.financeWindowDays !== null) @IsIn([7, 30]) financeWindowDays?: number | null;
  @IsOptional() @IsObject() access?: Record<string, string>;
}
