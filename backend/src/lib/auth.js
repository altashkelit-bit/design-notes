import crypto from 'node:crypto';
import { HttpError, wrap, now, uid, token } from './util.js';

export const SESSION_COOKIE = 'dn_session';
const SESSION_DAYS = 30;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const publicUser = (u) =>
  u ? { id: u._id, email: u.email, name: u.name, role: u.role, isAdmin: !!u.isAdmin } : null;

export async function createSession(db, res, userId) {
  const t = token(32);
  await db.collection('sessions').insertOne({ _id: sha(t), userId, expiresAt: new Date(now() + SESSION_DAYS * 864e5) });
  res.cookie(SESSION_COOKIE, t, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_DAYS * 864e5,
  });
}

export async function destroySession(db, req, res) {
  const t = req.cookies?.[SESSION_COOKIE];
  if (t) await db.collection('sessions').deleteOne({ _id: sha(t) });
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Middleware: attaches the signed-in user (or null) to req.user. */
export const loadUser = (db) =>
  wrap(async (req, res, next) => {
    req.user = null;
    const t = req.cookies?.[SESSION_COOKIE];
    if (t) {
      const s = await db.collection('sessions').findOne({ _id: sha(t) });
      if (s && new Date(s.expiresAt) > new Date()) req.user = await db.collection('users').findOne({ _id: s.userId });
    }
    next();
  });

export function requireUser(req) {
  if (!req.user) throw new HttpError(401, 'يجب تسجيل الدخول');
  return req.user;
}

export function requireAdmin(req) {
  const u = requireUser(req);
  if (!u.isAdmin) throw new HttpError(403, 'هذه العملية للمدير فقط');
  return u;
}

export const userCount = (db) => db.collection('users').countDocuments({});

export async function validInvite(db, t) {
  if (!t || typeof t !== 'string') return null;
  return db.collection('invites').findOne({ _id: t, usedBy: null, expiresAt: { $gt: now() } });
}

export async function createUser(db, { email, name, role, password, isAdmin }) {
  const user = { _id: uid(), email, name, role, isAdmin: !!isAdmin, passwordHash: hashPassword(password), createdAt: now() };
  await db.collection('users').insertOne(user);
  return user;
}

// Simple in-memory limiter for login/register attempts (per IP).
const hits = new Map();
export function rateLimit(req, key, max = 10, windowMs = 60_000) {
  const k = `${key}:${req.ip}`;
  const t = now();
  const arr = (hits.get(k) || []).filter((x) => t - x < windowMs);
  arr.push(t);
  hits.set(k, arr);
  if (arr.length > max) throw new HttpError(429, 'محاولات كثيرة، حاول بعد دقيقة');
}
