import { Router } from 'express';
import { HttpError, wrap, now, str, oneOf, token, ROLES } from '../lib/util.js';
import {
  createUser, createSession, destroySession, publicUser, userCount, validInvite, rateLimit,
  verifyPassword, hashPassword, requireUser, requireAdmin,
} from '../lib/auth.js';

const INVITE_DAYS = 7;

export default function authRoutes(db) {
  const r = Router();
  const users = db.collection('users');
  const invites = db.collection('invites');

  // Is this the very first account? Is an invite link still valid?
  r.get('/auth/register', wrap(async (req, res) => {
    res.json({ firstUser: (await userCount(db)) === 0, inviteValid: !!(await validInvite(db, req.query.invite)) });
  }));

  // The first account becomes the admin. After that, registration needs an invite link from the admin.
  r.post('/auth/register', wrap(async (req, res) => {
    rateLimit(req, 'register');
    const b = req.body || {};
    const email = str(b.email, 200).trim().toLowerCase();
    const name = str(b.name, 60).trim();
    const password = str(b.password, 200);
    const role = oneOf(b.role, ROLES, 'designer');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'البريد الإلكتروني غير صالح');
    if (!name) throw new HttpError(400, 'اكتب اسمك');
    if (password.length < 8) throw new HttpError(400, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
    const first = (await userCount(db)) === 0;
    const invite = first ? null : await validInvite(db, b.invite);
    if (!first && !invite) throw new HttpError(403, 'التسجيل يحتاج رابط دعوة صالحاً من مدير الفريق');
    if (await users.findOne({ email })) throw new HttpError(409, 'هذا البريد مسجّل مسبقاً');
    const user = await createUser(db, { email, name, role, password, isAdmin: first });
    if (invite) await invites.updateOne({ _id: invite._id }, { $set: { usedBy: user._id } });
    await createSession(db, res, user._id);
    res.json({ user: publicUser(user) });
  }));

  r.post('/auth/login', wrap(async (req, res) => {
    rateLimit(req, 'login');
    const b = req.body || {};
    const user = await users.findOne({ email: str(b.email, 200).trim().toLowerCase() });
    if (!user || !verifyPassword(str(b.password, 200), user.passwordHash)) throw new HttpError(401, 'البريد أو كلمة المرور غير صحيحة');
    await createSession(db, res, user._id);
    res.json({ user: publicUser(user) });
  }));

  r.post('/auth/logout', wrap(async (req, res) => {
    await destroySession(db, req, res);
    res.json({ ok: true });
  }));

  r.get('/auth/me', (req, res) => res.json({ user: publicUser(req.user) }));

  // Update your own name, role or password.
  r.patch('/auth/me', wrap(async (req, res) => {
    const u = requireUser(req);
    const b = req.body || {};
    const name = b.name !== undefined ? str(b.name, 60).trim() : u.name;
    const role = b.role !== undefined ? oneOf(b.role, ROLES, u.role) : u.role;
    if (!name) throw new HttpError(400, 'الاسم مطلوب');
    const set = { name, role };
    if (b.newPassword !== undefined) {
      if (!verifyPassword(str(b.password, 200), u.passwordHash)) throw new HttpError(400, 'كلمة المرور الحالية غير صحيحة');
      if (str(b.newPassword, 200).length < 8) throw new HttpError(400, 'كلمة المرور الجديدة قصيرة');
      set.passwordHash = hashPassword(b.newPassword);
    }
    await users.updateOne({ _id: u._id }, { $set: set });
    res.json({ user: publicUser({ ...u, ...set }) });
  }));

  /* ---------- Team ---------- */
  r.get('/team/users', wrap(async (req, res) => {
    requireUser(req);
    const list = await users.find({}).sort({ createdAt: 1 }).toArray();
    res.json({ users: list.map(publicUser) });
  }));

  r.delete('/team/users/:id', wrap(async (req, res) => {
    const admin = requireAdmin(req);
    if (req.params.id === admin._id) throw new HttpError(400, 'لا يمكنك حذف حسابك');
    await users.deleteOne({ _id: req.params.id });
    await db.collection('sessions').deleteMany({ userId: req.params.id });
    res.json({ ok: true });
  }));

  r.get('/team/invites', wrap(async (req, res) => {
    requireAdmin(req);
    const list = await invites.find({ usedBy: null, expiresAt: { $gt: now() } }).sort({ createdAt: -1 }).toArray();
    res.json({ invites: list.map((i) => ({ token: i._id, createdAt: i.createdAt, expiresAt: i.expiresAt })) });
  }));

  r.post('/team/invites', wrap(async (req, res) => {
    const admin = requireAdmin(req);
    const inv = { _id: token(18), createdBy: admin._id, createdAt: now(), expiresAt: now() + INVITE_DAYS * 864e5, usedBy: null };
    await invites.insertOne(inv);
    res.json({ token: inv._id, expiresAt: inv.expiresAt });
  }));

  r.delete('/team/invites/:token', wrap(async (req, res) => {
    requireAdmin(req);
    await invites.deleteOne({ _id: req.params.token, usedBy: null });
    res.json({ ok: true });
  }));

  return r;
}
