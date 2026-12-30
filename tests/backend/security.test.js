import test from 'node:test';
import assert from 'node:assert/strict';
import { isOriginAllowed } from '../../backend/src/origins.js';
import { detectMedia, validateMedia } from '../../backend/src/upload-validation.js';

test('CORS only allows explicitly configured browser origins', () => {
  assert.equal(isOriginAllowed(undefined, 'https://clinic.example'), true);
  assert.equal(isOriginAllowed('https://clinic.example', 'https://clinic.example'), true);
  assert.equal(isOriginAllowed('https://admin.example', 'https://clinic.example, https://admin.example'), true);
  assert.equal(isOriginAllowed('https://evil.example', 'https://clinic.example'), false);
  assert.equal(isOriginAllowed('https://clinic.example', ''), false);
});

test('upload validation detects supported signatures and rejects MIME or extension spoofing', () => {
  const samples = [
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00]), '.jpg'],
    ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'],
    ['image/gif', Buffer.from('GIF89a'), '.gif'],
    ['image/webp', Buffer.from('RIFF0000WEBP'), '.webp'],
    ['video/mp4', Buffer.from('0000ftypisom'), '.mp4'],
    ['video/webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), '.webm']
  ];
  for (const [mime, buffer, ext] of samples) {
    assert.equal(detectMedia(buffer)?.mime, mime);
    assert.equal(validateMedia(buffer, mime)?.ext, ext);
    assert.equal(validateMedia(buffer, 'image/svg+xml'), null);
  }
  assert.equal(detectMedia(Buffer.from('<svg onload="alert(1)"/>')), null);
  assert.equal(validateMedia('not a buffer', 'image/png'), null);
});
