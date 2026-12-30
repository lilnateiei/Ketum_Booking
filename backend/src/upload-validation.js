const signatures = [
  { mime: 'image/jpeg', ext: '.jpg', matches: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: '.png', matches: b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/gif', ext: '.gif', matches: b => b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')) },
  { mime: 'image/webp', ext: '.webp', matches: b => b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
  { mime: 'video/mp4', ext: '.mp4', matches: b => b.length >= 12 && b.subarray(4, 8).toString('ascii') === 'ftyp' },
  { mime: 'video/webm', ext: '.webm', matches: b => b.length >= 4 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) }
];

export function detectMedia(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  return signatures.find(signature => signature.matches(buffer)) || null;
}

export function validateMedia(buffer, declaredMime) {
  const detected = detectMedia(buffer);
  return detected?.mime === declaredMime ? detected : null;
}
