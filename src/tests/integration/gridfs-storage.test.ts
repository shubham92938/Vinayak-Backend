import { it, expect, beforeAll, afterAll } from 'vitest';
import sharp from 'sharp';
import mongoose from 'mongoose';
import type { Response } from 'superagent';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { memoryStorage } from '../helpers/storage.js';
import { as, login, http, USERS, SVA, IAS } from '../helpers/api.js';
import { setStorageAdapter } from '../../modules/uploads/storage-adapter.js';
import { GridFSStorageAdapter } from '../../modules/uploads/gridfs-storage.js';
import { createFileToken } from '../../modules/uploads/file-url.js';
import { seedDatabase } from '../../seed/run-seed.js';

/** Collect the raw response body as a Buffer, whatever the content type. */
const binary = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};
const fetchFile = (url: string) => http().get(url).buffer(true).parse(binary as any);
const filesColl = () => mongoose.connection.db!.collection('uploads.files');
const chunksColl = () => mongoose.connection.db!.collection('uploads.chunks');

describeDb('GridFS file storage', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  let ias: ReturnType<typeof as>;
  let png: Buffer;
  let firstPath: string;
  let firstUrl: string;

  beforeAll(async () => {
    setStorageAdapter(new GridFSStorageAdapter());
    sa = as(await login(USERS.superAdmin));
    ias = as(await login(USERS.iasAdmin));
    png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 20, g: 140, b: 60 } } })
      .png()
      .toBuffer();
  });

  afterAll(() => {
    setStorageAdapter(memoryStorage);
  });

  it('stores an uploaded product image in GridFS and returns a signed API URL', async () => {
    const res = await sa.upload(`/firms/${SVA}/products/sva-prod-01/image`, 'file', png, 'urea.png', 'image/png');
    expect(res.status).toBe(200);
    const image = res.body.data.image;
    expect(image.storagePath).toMatch(new RegExp(`^firms/${SVA}/products/sva-prod-01/.+\\.webp$`));
    expect(image.mimeType).toBe('image/webp');
    expect(image.width).toBe(1200); // resized from 1600
    expect(image.url).toMatch(/\/api\/v1\/files\/[A-Za-z0-9_-]+\.\d+\.[A-Za-z0-9_-]{43}$/);
    firstPath = image.storagePath;
    firstUrl = image.url;

    const stored = await filesColl().findOne({ filename: firstPath });
    expect(stored).toBeTruthy();
    expect(stored!.length).toBe(image.size);
    expect(stored!.metadata).toMatchObject({ contentType: 'image/webp', firmId: SVA });
  });

  it('serves the file without an Authorization header (works in <img src>)', async () => {
    const res = await fetchFile(firstUrl);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toMatch(/^private, max-age=\d+, immutable$/);
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers.etag).toMatch(/^"[0-9a-f]{24}"$/);
    const body = res.body as Buffer;
    expect(body.length).toBe(Number(res.headers['content-length']));
    expect(body.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(body.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const meta = await sharp(body).metadata();
    expect(meta.width).toBe(1200);
  });

  it('answers conditional and HEAD requests', async () => {
    const first = await fetchFile(firstUrl);
    const notModified = await http().get(firstUrl).set('If-None-Match', first.headers.etag);
    expect(notModified.status).toBe(304);
    const head = await http().head(firstUrl);
    expect(head.status).toBe(200);
    expect(head.headers['content-length']).toBe(first.headers['content-length']);
  });

  it('rejects tampered, re-pointed and expired links', async () => {
    const token = firstUrl.split('/files/')[1];
    const last = token.slice(-1);
    const tampered = await http().get(`/api/v1/files/${token.slice(0, -1)}${last === 'A' ? 'B' : 'A'}`);
    expect(tampered.status).toBe(403);
    expect(tampered.body.error.code).toBe('FORBIDDEN');

    const [, exp, sig] = token.split('.');
    const otherPath = Buffer.from(firstPath.replace(SVA, IAS)).toString('base64url');
    expect((await http().get(`/api/v1/files/${otherPath}.${exp}.${sig}`)).status).toBe(403);

    const expired = createFileToken(firstPath, 60 * 60 * 1000, Date.now() - 3 * 60 * 60 * 1000);
    const res = await http().get(`/api/v1/files/${expired}`);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/expired/);

    expect((await http().get('/api/v1/files/not-a-token')).status).toBe(403);
  });

  it('returns a fresh working URL when the product is read again', async () => {
    const res = await sa.get(`/firms/${SVA}/products/sva-prod-01`);
    expect(res.status).toBe(200);
    expect(res.body.data.image.storagePath).toBe(firstPath);
    expect((await fetchFile(res.body.data.image.url)).status).toBe(200);
  });

  it('keeps files firm-scoped: another firm cannot reach the product to get a link', async () => {
    const res = await ias.get(`/firms/${SVA}/products/sva-prod-01`);
    expect(res.status).toBe(403);
  });

  it('deletes the old file when the image is replaced', async () => {
    const res = await sa.upload(`/firms/${SVA}/products/sva-prod-01/image`, 'file', png, 'urea-v2.png', 'image/png');
    expect(res.status).toBe(200);
    const newPath = res.body.data.image.storagePath;
    expect(newPath).not.toBe(firstPath);
    expect(await filesColl().countDocuments({ filename: firstPath })).toBe(0);
    expect((await http().get(firstUrl)).status).toBe(404);
    expect((await fetchFile(res.body.data.image.url)).status).toBe(200);
  });

  it('removes the file and its chunks when the image is deleted', async () => {
    const before = await sa.get(`/firms/${SVA}/products/sva-prod-01`);
    const { storagePath, url } = before.body.data.image;
    const stored = await filesColl().findOne({ filename: storagePath });
    expect(await chunksColl().countDocuments({ files_id: stored!._id })).toBeGreaterThan(0);

    const res = await sa.delete(`/firms/${SVA}/products/sva-prod-01/image`);
    expect(res.status).toBe(200);
    expect(res.body.data.image ?? null).toBeNull();
    expect(await filesColl().countDocuments({ filename: storagePath })).toBe(0);
    expect(await chunksColl().countDocuments({ files_id: stored!._id })).toBe(0);
    expect((await http().get(url)).status).toBe(404);
  });

  it('stores firm logos too', async () => {
    const res = await sa.upload(`/firms/${SVA}/logo`, 'file', png, 'logo.png', 'image/png');
    expect(res.status).toBe(200);
    expect(res.body.data.storagePath).toMatch(new RegExp(`^firms/${SVA}/logo/`));
    expect((await fetchFile(res.body.data.url)).status).toBe(200);
  });

  it('seed:reset clears stored files along with the records', async () => {
    expect(await filesColl().countDocuments()).toBeGreaterThan(0);
    await seedDatabase({ reset: true, password: 'demo123' });
    expect(await filesColl().countDocuments()).toBe(0);
    expect(await chunksColl().countDocuments()).toBe(0);
  });
});
