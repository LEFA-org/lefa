import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { fromPgError, HttpError } from '../errors.js';

const STATUS_CODE: Record<number, string> = { 400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 413: 'payload_too_large', 415: 'unsupported_media_type', 429: 'rate_limited' };

/** Maps any error to the API's `{ error: { code, message, details } }` shape (same as before Nest). */
export function toErrorBody(err: unknown): { status: number; body: { error: { code: string; message: string; details?: unknown } } } | null {
  const http = err instanceof HttpError ? err : fromPgError(err);
  if (http) return { status: http.status, body: { error: { code: http.code, message: http.message, details: http.details } } };
  if (err instanceof HttpException) {
    const status = err.getStatus();
    if (status >= 500) return null;
    const res = err.getResponse();
    const message = typeof res === 'string' ? res : String((res as { message?: unknown }).message ?? err.message);
    return { status, body: { error: { code: STATUS_CODE[status] ?? 'bad_request', message } } };
  }
  // Fastify-level errors (body parsing, size limits, content type) carry their own 4xx status.
  const e = err as { statusCode?: number; code?: string; message?: string };
  if (e?.statusCode && e.statusCode < 500) return { status: e.statusCode, body: { error: { code: e.code ?? 'bad_request', message: e.message ?? '' } } };
  return null;
}

const INTERNAL = { error: { code: 'internal', message: '일시적인 오류가 발생했습니다.' } };

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger('Api');
  catch(err: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const mapped = toErrorBody(err);
    if (mapped) return reply.status(mapped.status).send(mapped.body);
    this.log.error(err);
    return reply.status(500).send(INTERNAL);
  }
}

export const sendInternal = (reply: FastifyReply) => reply.status(500).send(INTERNAL);
