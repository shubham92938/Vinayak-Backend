#!/usr/bin/env node
/**
 * Validate docs/openapi.yaml against the OpenAPI 3 schema and resolve all $refs.
 * Route coverage (every Express route documented) is checked by
 * src/tests/integration/openapi-coverage.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import SwaggerParser from '@apidevtools/swagger-parser';

const file = path.resolve(process.cwd(), 'docs/openapi.yaml');
try {
  const doc = parse(fs.readFileSync(file, 'utf8'));
  const api = await SwaggerParser.validate(doc);
  const ops = Object.values(api.paths).reduce((t, p) => t + Object.keys(p).filter((k) => ['get', 'post', 'put', 'patch', 'delete'].includes(k)).length, 0);
  console.log(`✔ ${path.relative(process.cwd(), file)} is valid OpenAPI ${api.openapi} — ${Object.keys(api.paths).length} paths, ${ops} operations`);
} catch (err) {
  console.error(`✖ OpenAPI validation failed: ${err.message}`);
  process.exit(1);
}
