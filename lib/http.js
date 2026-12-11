import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** Wrap a route handler: turns thrown HttpErrors into JSON responses. */
export function handle(fn) {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'حدث خطأ غير متوقع في الخادم' }, 500);
    }
  };
}

export async function body(req) {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'طلب غير صالح');
  }
}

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
