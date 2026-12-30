export function isOriginAllowed(origin, configured = process.env.CLIENT_URL || '') {
  if (!origin) return true;
  return configured.split(',').map(value => value.trim()).filter(Boolean).includes(origin);
}

export function corsOrigin(origin, callback) {
  callback(null, isOriginAllowed(origin));
}
