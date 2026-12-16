import { CallHandler, Catch, ArgumentsHost, ConsoleLogger, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import { createHmac } from 'node:crypto';
import type { Observable } from 'rxjs';

/** Marks the request span as failed, with the exception and its stack, so Atlas can group and explain the error. */
@Catch()
export class AtlasExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const span = trace.getActiveSpan();
    if (span && (!(exception instanceof HttpException) || exception.getStatus() >= 500)) {
      span.recordException(exception as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: exception instanceof Error ? exception.message : 'Unhandled error' });
    }
    super.catch(exception, host);
  }
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const AUTH_ROUTE = /\/auth\/(login|signin|sign-in)\/?$/i;

/**
 * Tells Atlas which account a sign-in attempt was for, without sending the address itself: a masked form to read
 * and a short keyed hash to tell accounts apart. Only values shaped like an email are used, because people
 * sometimes type a password into that box.
 */
@Injectable()
export class AtlasInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const span = trace.getActiveSpan();
    if (span && req?.method === 'POST' && AUTH_ROUTE.test(String(req.path ?? req.url ?? '').split('?')[0])) {
      const who = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (EMAIL.test(who)) {
        const [local, domain] = who.split('@');
        const hash = createHmac('sha256', process.env.ATLAS_PII_SALT || process.env.ATLAS_KEY || 'atlas').update(who).digest('hex').slice(0, 6);
        span.setAttribute('enduser.id', `${local.slice(0, 2)}***@${domain}#${hash}`);
      }
    }
    return next.handle();
  }
}

const SEVERITY: Record<string, [SeverityNumber, string]> = { verbose: [SeverityNumber.TRACE, 'TRACE'], debug: [SeverityNumber.DEBUG, 'DEBUG'], log: [SeverityNumber.INFO, 'INFO'], warn: [SeverityNumber.WARN, 'WARN'], error: [SeverityNumber.ERROR, 'ERROR'], fatal: [SeverityNumber.FATAL, 'FATAL'] };

/** The normal Nest console logger, which also sends each line to Atlas. */
export class AtlasLogger extends ConsoleLogger {
  private emit(level: string, message: unknown, rest: unknown[]) {
    const [severityNumber, severityText] = SEVERITY[level];
    const context = typeof rest[rest.length - 1] === 'string' ? (rest[rest.length - 1] as string) : undefined;
    const stack = level === 'error' && typeof rest[0] === 'string' && rest.length > 1 ? (rest[0] as string) : undefined;
    logs.getLogger('nest').emit({ severityNumber, severityText, body: typeof message === 'string' ? message : JSON.stringify(message), attributes: { ...(context ? { context } : {}), ...(stack ? { 'exception.stacktrace': stack } : {}) } });
  }
  log(message: unknown, ...rest: unknown[]) { this.emit('log', message, rest); super.log(message, ...(rest as [])); }
  warn(message: unknown, ...rest: unknown[]) { this.emit('warn', message, rest); super.warn(message, ...(rest as [])); }
  error(message: unknown, ...rest: unknown[]) { this.emit('error', message, rest); super.error(message, ...(rest as [])); }
  fatal(message: unknown, ...rest: unknown[]) { this.emit('fatal', message, rest); super.fatal(message, ...(rest as [])); }
}
