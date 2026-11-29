/**
 * Keeps docs/openapi.yaml honest: every Express route must be documented and
 * every documented operation must exist. Needs no database.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import app from '../../app.js';
import { http } from '../helpers/api.js';

function mountPath(layer: any): string {
  if (layer.regexp?.fast_slash) return '';
  let keyIdx = 0;
  const nextKey = () => `{${layer.keys?.[keyIdx++]?.name ?? 'param'}}`;
  return layer.regexp.source
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?:\\\/\(\[\^(?:\\)?\/\]\+\?\)\)/g, () => `/${nextKey()}`)
    .replace(/\(\?:\(\[\^(?:\\)?\/\]\+\?\)\)/g, () => nextKey())
    .replace(/\\\//g, '/');
}

function collectRoutes(stack: any[], prefix: string, out: Set<string>) {
  for (const layer of stack) {
    if (layer.route) {
      const p = (prefix + layer.route.path).replace(/:(\w+)/g, '{$1}').replace(/\/$/, '') || '/';
      for (const m of Object.keys(layer.route.methods)) out.add(`${m.toUpperCase()} ${p}`);
    } else if (layer.name === 'router' && layer.handle?.stack) {
      collectRoutes(layer.handle.stack, prefix + mountPath(layer), out);
    }
  }
}

describe('OpenAPI coverage', () => {
  const spec = parse(fs.readFileSync(path.resolve(process.cwd(), 'docs/openapi.yaml'), 'utf8'));
  const documented = new Set<string>();
  for (const [p, ops] of Object.entries<any>(spec.paths)) {
    for (const m of Object.keys(ops)) if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) documented.add(`${m.toUpperCase()} ${p}`);
  }

  const actual = new Set<string>();
  collectRoutes((app as any)._router.stack, '', actual);
  const apiRoutes = new Set(
    [...actual]
      .filter((r) => r.includes(' /api/v1/') && !r.includes('/openapi.json') && !r.includes('/docs'))
      .map((r) => r.replace(' /api/v1', ' ')),
  );

  it('discovers the API routes', () => {
    expect(apiRoutes.size).toBeGreaterThan(100);
  });

  it('documents every implemented route', () => {
    const missing = [...apiRoutes].filter((r) => !documented.has(r)).sort();
    expect(missing).toEqual([]);
  });

  it('implements every documented operation', () => {
    const extra = [...documented].filter((r) => !apiRoutes.has(r)).sort();
    expect(extra).toEqual([]);
  });

  it('serves the spec and Swagger UI', async () => {
    const json = await http().get('/api/v1/openapi.json');
    expect(json.status).toBe(200);
    expect(json.body.openapi).toBe('3.0.3');
    const ui = await http().get('/api/v1/docs/');
    expect(ui.status).toBe(200);
    expect(ui.text).toContain('swagger');
  });
});
