import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Let async route handlers throw: errors go to the error middleware. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const now = () => Date.now();
export const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
export const token = (n = 24) => crypto.randomBytes(n).toString('base64url');

/** Accept a client-generated id only if it is a short safe string. */
export const safeId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(v) ? v : uid());

export const str = (v, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');
export const oneOf = (v, list, d) => (list.includes(v) ? v : d);
export const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const ROLES = ['designer', 'developer'];
export const TYPES = ['dev', 'bug', 'design', 'content', 'question'];
export const STATUSES = ['open', 'progress', 'done'];
