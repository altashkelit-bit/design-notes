import { db } from '@/lib/db';
import { handle, json, body, str, HttpError } from '@/lib/http';
import { verifyPassword, createSession, publicUser, rateLimit } from '@/lib/auth';

export const POST = handle(async (req) => {
  rateLimit(req, 'login', 10);
  const b = await body(req);
  const email = str(b.email, 200).trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(str(b.password, 200), user.password_hash))
    throw new HttpError(401, 'البريد أو كلمة المرور غير صحيحة');
  await createSession(user.id);
  return json({ user: publicUser(user) });
});
