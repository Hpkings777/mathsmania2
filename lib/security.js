const rateBuckets = new Map();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanup = Date.now();

function cleanupBuckets(now) {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  for (const [key, entry] of rateBuckets.entries()) {
    if (now > entry.resetAt && (!entry.lockedUntil || now > entry.lockedUntil)) {
      rateBuckets.delete(key);
    }
  }
}

function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || 'unknown';
}

function getUserAgent(req) {
  return String(req.headers?.['user-agent'] || '').slice(0, 180);
}

function applySecurityHeaders(res, isApi = true) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isApi) res.setHeader('Cache-Control', 'no-store, max-age=0');
}

function checkRateLimit(scope, key) {
  const now = Date.now();
  cleanupBuckets(now);
  const entry = rateBuckets.get(`${scope}:${key}`);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.lockedUntil && now < entry.lockedUntil) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(scope, key, { maxAttempts = 5, windowMs = 15 * 60 * 1000, lockoutMs = 15 * 60 * 1000 } = {}) {
  const now = Date.now();
  const bucketKey = `${scope}:${key}`;
  let entry = rateBuckets.get(bucketKey);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs, lockedUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= maxAttempts) entry.lockedUntil = now + lockoutMs;
  rateBuckets.set(bucketKey, entry);
  return {
    attempts: entry.count,
    remaining: Math.max(0, maxAttempts - entry.count),
    locked: Boolean(entry.lockedUntil && now < entry.lockedUntil),
    retryAfterSec: entry.lockedUntil ? Math.ceil((entry.lockedUntil - now) / 1000) : 0,
  };
}

function clearRateLimit(scope, key) {
  rateBuckets.delete(`${scope}:${key}`);
}

function evaluatePasswordStrength(password) {
  const pwd = String(password || '');
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 10) score += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;
  const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'];
  return { score, label: labels[Math.min(score, labels.length - 1)] };
}

function resetAllRateLimits() {
  rateBuckets.clear();
}

module.exports = {
  getClientIp,
  getUserAgent,
  applySecurityHeaders,
  checkRateLimit,
  recordFailedAttempt,
  clearRateLimit,
  evaluatePasswordStrength,
  resetAllRateLimits,
};
