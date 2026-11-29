import { describe, it, expect } from 'vitest';
import { verifyFileSignature } from '../../modules/uploads/upload.service.js';

describe('file signature validation', () => {
  it('accepts real magic bytes', () => {
    expect(verifyFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), 'image/jpeg')).toBe(true);
    expect(verifyFileSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), 'image/png')).toBe(true);
    expect(verifyFileSignature(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]), 'image/webp')).toBe(true);
    expect(verifyFileSignature(Buffer.from('%PDF-1.7'), 'application/pdf')).toBe(true);
  });

  it('rejects spoofed or executable content', () => {
    expect(verifyFileSignature(Buffer.from('MZ\x90\x00 fake exe'), 'image/png')).toBe(false); // PE header
    expect(verifyFileSignature(Buffer.from('<?php echo 1; ?>'), 'image/jpeg')).toBe(false);
    expect(verifyFileSignature(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('AVI ')]), 'image/webp')).toBe(false);
    expect(verifyFileSignature(Buffer.from([0xff, 0xd8, 0xff]), 'image/gif')).toBe(false); // unsupported type
  });
});
