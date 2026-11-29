import { z } from 'zod';

/** Remove ZodDefault / ZodOptional wrappers to reach the underlying type. */
function unwrapDefaults(t: z.ZodType): z.ZodType {
  let cur: any = t;
  while (cur instanceof z.ZodDefault || cur instanceof z.ZodOptional) {
    cur = cur.unwrap();
  }
  return cur;
}

/**
 * Build a PATCH schema from a create schema: every field becomes optional
 * and **defaults are stripped**, so omitted fields are left untouched
 * (Zod v4 would otherwise inject defaults into `.partial()` objects and a
 * PATCH could silently reset prices, status, etc.). `omit` removes fields
 * that must not be patched directly (e.g. stock quantity).
 */
export function patchSchema<S extends z.ZodRawShape>(schema: z.ZodObject<S>, omit: (keyof S)[] = []) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, value] of Object.entries(schema.shape)) {
    if (omit.includes(key as keyof S)) continue;
    shape[key] = unwrapDefaults(value as z.ZodType).optional();
  }
  return z.object(shape); // unknown keys are stripped (mass-assignment protection)
}
