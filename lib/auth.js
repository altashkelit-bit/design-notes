import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { db, now } from './db';
import { HttpError, uid, token } from './http';

export const SESSION_COOKIE = 'dn_session';
const SESSION_DAYS = 30;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function publicUser(u) {
  return u ? { id: u.id, email: u.email, name: u.name, role: u.role, isAdmin: !!u.is_admin } : null;
}

export async function createSession(userId) {
  const t = token(32);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    sha(t), userId, now() + SESSION_DAYS * 864e5
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, t, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const t = jar.get(SESSION_COOKIE)?.value;
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(t));
  jar.delete(SESSION_COOKIE);
}

/** The signed-in user (raw row) or null. Works in route handlers and server components. */
export async function currentUser() {
  const jar = await cookies();
  const t = jar.get(SESSION_COOKIE)?.value;
  if (!t) return null;
  const row = db
    .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .get(sha(t), now());
  return row || null;
}

export async function requireUser() {
  const u = await currentUser();
  if (!u) throw new HttpError(401, 'يجب تسجيل الدخول');
  return u;
}

export async function requireAdmin() {
  const u = await requireUser();
  if (!u.is_admin) throw new HttpError(403, 'هذه العملية للمدير فقط');
  return u;
}

export const userCount = () => db.prepare('SELECT COUNT(*) c FROM users').get().c;

export function validInvite(t) {
  if (!t) return null;
  return db.prepare('SELECT * FROM invites WHERE token = ? AND used_by IS NULL AND expires_at > ?').get(t, now()) || null;
}

export function createUser({ email, name, role, password, isAdmin }) {
  const id = uid();
  db.prepare(
    'INSERT INTO users (id, email, name, role, is_admin, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, email, name, role, isAdmin ? 1 : 0, hashPassword(password), now());
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

// Simple in-memory limiter for login/register attempts (per IP).
const hits = new Map();
export function rateLimit(req, key, max = 10, windowMs = 60_000) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const k = `${key}:${ip}`;
  const t = now();
  const arr = (hits.get(k) || []).filter((x) => t - x < windowMs);
  arr.push(t);
  hits.set(k, arr);
  if (arr.length > max) throw new HttpError(429, 'محاولات كثيرة، حاول بعد دقيقة');
}
