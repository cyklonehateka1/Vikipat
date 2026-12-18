import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { Repository } from 'typeorm';
import { atLeast, effectiveAccess, isRole, permissionsFor, type Level, type Menu } from '@vikipat/domain';
import { SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { User } from './entities';

export type AuthUser={id:string;email:string;name:string;role:string;permissions:readonly string[];access:Record<Menu,Level>;csrf:string;tokenVersion:number;mustChangePassword:boolean;departmentId:string|null;strict:boolean;financeWindowDays:number|null};
export function parseAccess(raw:string|undefined|null){try{return JSON.parse(raw||'{}')}catch{return {}}}
declare module 'express-serve-static-core' { interface Request { user?:AuthUser } }

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt:JwtService,@InjectRepository(User) private users:Repository<User>){}
  async canActivate(context:ExecutionContext){
    const request=context.switchToHttp().getRequest<Request>();
    const token=request.cookies?.admin_session;
    if(!token)throw new UnauthorizedException('Authentication required');
    try{
      const payload=await this.jwt.verifyAsync<AuthUser>(token,{issuer:'vikipat-api',audience:'vikipat-admin'});
      const user=await this.users.findOneBy({id:payload.id});
      if(!user||user.tokenVersion!==payload.tokenVersion||!user.isActive||!isRole(user.role))throw new UnauthorizedException('Session is no longer valid');
      request.user={...payload,email:user.email,name:user.name,role:user.role,permissions:permissionsFor(user.role,parseAccess(user.access)),access:effectiveAccess(user.role,parseAccess(user.access)),mustChangePassword:user.mustChangePassword,departmentId:user.departmentId,strict:user.strict,financeWindowDays:user.financeWindowDays};
      return true;
    }catch(error){
      if(error instanceof UnauthorizedException)throw error;
      throw new UnauthorizedException('Session expired');
    }
  }
}
@Injectable()
export class PasswordChangedGuard implements CanActivate {
  canActivate(context:ExecutionContext){
    const user=context.switchToHttp().getRequest<Request>().user;
    if(user?.mustChangePassword)throw new ForbiddenException('Password change required');
    return true;
  }
}
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context:ExecutionContext){
    const request=context.switchToHttp().getRequest<Request>();
    if(['GET','HEAD','OPTIONS'].includes(request.method))return true;
    const provided=request.headers['x-csrf-token'];
    if(!provided||provided!==request.user?.csrf)throw new ForbiddenException('Invalid CSRF token');
    return true;
  }
}

export const NEEDS_MENU='needs-menu';
// Marks a route with the menu it belongs to; reads need view, POST needs create, PUT/PATCH/DELETE need edit.
export const Needs=(menu:Menu,level?:Level)=>SetMetadata(NEEDS_MENU,{menu,level});
const levelForMethod=(method:string):Level=>method==='GET'||method==='HEAD'?'view':method==='POST'?'create':'edit';
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private reflector:Reflector){}
  canActivate(context:ExecutionContext){
    const rule=this.reflector.getAllAndOverride<{menu:Menu;level?:Level}>(NEEDS_MENU,[context.getHandler(),context.getClass()]);
    const request=context.switchToHttp().getRequest<Request>();
    if(!rule||!request.user)throw new ForbiddenException('Access not allowed');
    if(!atLeast(request.user.access?.[rule.menu],rule.level??levelForMethod(request.method)))throw new ForbiddenException('Your access to this section does not allow that');
    return true;
  }
}
@Injectable()
export class AdminOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (context.switchToHttp().getRequest<Request>().user?.role !== 'admin') {
      throw new ForbiddenException('Administrator access required');
    }
    return true;
  }
}
@Injectable()
export class OperationsGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (!context.switchToHttp().getRequest<Request>().user?.permissions.includes('operations.read')) {
      throw new ForbiddenException('Operations access required');
    }
    return true;
  }
}
