import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { badRequest } from '../errors.js';

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest('입력값을 확인해 주세요.', z.flattenError(r.error).fieldErrors);
  return r.data;
}

/** `@Body(new ZodPipe(Schema))` — validates and returns the parsed value (defaults applied). */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown): z.infer<T> {
    return parse(this.schema, value);
  }
}
