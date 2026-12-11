import { db, now } from '@/lib/db';
import { handle, json, body, str, oneOf, ROLES, HttpError } from '@/lib/http';
import { createUser, createSession, publicUser, userCount, validInvite, rateLimit } from '@/lib/auth';

// The first account becomes the admin. After that, registration needs an invite link from the admin.
export const POST = handle(async (req) => {
  rateLimit(req, 'register', 10);
  const b = await body(req);
  const email = str(b.email, 200).trim().toLowerCase();
  const name = str(b.name, 60).trim();
  const password = str(b.password, 200);
  const role = oneOf(b.role, ROLES, 'designer');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'البريد الإلكتروني غير صالح');
  if (!name) throw new HttpError(400, 'اكتب اسمك');
  if (password.length < 8) throw new HttpError(400, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');

  const first = userCount() === 0;
  const invite = first ? null : validInvite(str(b.invite, 100));
  if (!first && !invite) throw new HttpError(403, 'التسجيل يحتاج رابط دعوة صالحاً من مدير الفريق');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'هذا البريد مسجّل مسبقاً');

  const user = createUser({ email, name, role, password, isAdmin: first });
  if (invite) db.prepare('UPDATE invites SET used_by = ? WHERE token = ?').run(user.id, invite.token);
  await createSession(user.id);
  return json({ user: publicUser(user) });
});

export const GET = handle(async (req) => {
  const t = new URL(req.url).searchParams.get('invite');
  return json({ firstUser: userCount() === 0, inviteValid: !!validInvite(t), now: now() });
});
