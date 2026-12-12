import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { hash } from 'bcryptjs';
import { Repository } from 'typeorm';
import { lockedFindOne } from './db';
import { AuditLog, User } from './entities';
import { CreateStaffDto, UpdateStaffDto } from './staff.dto';

const safeStaff = ({id, email, name, role, isActive, mustChangePassword, departmentId, strict, financeWindowDays}: User) => ({id, email, name, role, isActive, mustChangePassword, departmentId, strict, financeWindowDays});

@Injectable()
export class StaffService {
  constructor(@InjectRepository(User) private users: Repository<User>) {}

  async list() {
    return (await this.users.find({order: {name: 'ASC'}})).map(safeStaff);
  }

  async create(dto: CreateStaffDto, actor: string) {
    const passwordHash = await hash(dto.temporaryPassword, 12);
    const financeWindowDays = dto.role === 'secretary' ? dto.financeWindowDays ?? null : null;
    try {
      return await this.users.manager.transaction(async manager => {
        const users = manager.getRepository(User);
        const user = await users.save(users.create({email: dto.email.trim().toLowerCase(), name: dto.name.trim(), role: dto.role, passwordHash, isActive: true, mustChangePassword: true, departmentId: dto.departmentId, strict: dto.strict, financeWindowDays}));
        await manager.getRepository(AuditLog).save({actorEmail: actor, action: 'staff_created', entity: 'user', entityId: user.id, details: JSON.stringify({email: user.email, role: user.role})});
        return safeStaff(user);
      });
    } catch (error) {
      if ((error as {code?: string}).code === '23505') throw new ConflictException('An account already uses this email');
      throw error;
    }
  }

  async resetTemporaryPassword(id: string, temporaryPassword: string, actor: string) {
    const passwordHash = await hash(temporaryPassword, 12);
    return this.users.manager.transaction(async manager => {
      const users = manager.getRepository(User);
      const user = await lockedFindOne(manager, User, {id});
      if (!user) throw new NotFoundException('Staff account not found');
      if (user.role === 'admin') throw new BadRequestException('Administrator accounts cannot be changed in staff management');
      if (!user.mustChangePassword) throw new BadRequestException('This person has already signed in and set their own password');
      user.passwordHash = passwordHash;
      user.tokenVersion += 1;
      await users.save(user);
      await manager.getRepository(AuditLog).save({actorEmail: actor, action: 'staff_temporary_password_reset', entity: 'user', entityId: id, details: JSON.stringify({email: user.email})});
      return safeStaff(user);
    });
  }

  async update(id: string, dto: UpdateStaffDto, actorId: string, actor: string) {
    if (id === actorId) throw new BadRequestException('You cannot change your own access');
    const financeWindowDays = dto.role === 'secretary' ? dto.financeWindowDays ?? null : null;
    return this.users.manager.transaction(async manager => {
      const users = manager.getRepository(User);
      const user = await lockedFindOne(manager, User, {id});
      if (!user) throw new NotFoundException('Staff account not found');
      if (user.role === 'admin') throw new BadRequestException('Administrator accounts cannot be changed in staff management');
      const before = {role: user.role, isActive: user.isActive, departmentId: user.departmentId, strict: user.strict, financeWindowDays: user.financeWindowDays};
      user.role = dto.role;
      user.isActive = dto.isActive;
      user.departmentId = dto.departmentId;
      user.strict = dto.strict;
      user.financeWindowDays = financeWindowDays;
      const after = {role: user.role, isActive: user.isActive, departmentId: user.departmentId, strict: user.strict, financeWindowDays: user.financeWindowDays};
      if (JSON.stringify(before) === JSON.stringify(after)) return safeStaff(user);
      user.tokenVersion += 1;
      await users.save(user);
      await manager.getRepository(AuditLog).save({actorEmail: actor, action: 'staff_access_updated', entity: 'user', entityId: id, details: JSON.stringify({before, after})});
      return safeStaff(user);
    });
  }
}
