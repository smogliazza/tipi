import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const VALID_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Toda respuesta lleva `X-Request-Id` (docs/architecture/api-contracts.md#convenciones). */
export function requestIdMiddleware(request: Request, response: Response, next: NextFunction): void {
  const incoming = request.header('x-request-id');
  const requestId = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : `req_${randomUUID()}`;
  request.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  next();
}
