import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { HttpException } from './httpException';
import { logger } from '../logger';

export const errorHandler = (err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    const errors = err.errors.map((e) => ({
      field: e.path.length ? e.path.join('.') : '_root',
      message: e.message,
    }));
    return res.status(422).json({
      success: false,
      message: errors[0]?.message ?? 'Validation failed',
      error: errors,
    });
  }

  if (err instanceof HttpException) {
    return res.status(err.status).json({
      success: false,
      message: err.message,
      key: err.key,
      ...(err.params && { params: err.params }),
    });
  }

  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue || err.keyPattern || {});
    logger.error(`[Duplicate key]: ${fields.join(', ') || 'unknown field'}`, {
      path: req.path,
      method: req.method,
      keyValue: err.keyValue,
    });
    return res.status(409).json({
      success: false,
      message: fields.length
        ? `Duplicate value for ${fields.join(', ')}`
        : 'Duplicate key',
      key: 'duplicate_key',
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid id',
      key: 'invalid_id',
    });
  }

  logger.error(`[Error]: ${err.message || err}`, {
    path: req.path,
    method: req.method,
    stack: err.stack,
  });

  res.status(err.status || 500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
};
