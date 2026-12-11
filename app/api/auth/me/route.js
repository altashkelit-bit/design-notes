import { db } from '@/lib/db';
import { handle, json, body, str, oneOf, ROLES, HttpError } from '@/lib/http';
import { currentUser, requireUser, publicUser, verifyPassword, hashPassword } from '@/lib/auth';

export const GET = handle(async () => json({ user: publicUser(await currentUser()) }));

// Update your own name, role or password.
export const PATCH = handle(async (req) => {
  const u = await requireUser();
  const b = await body(req);
  const name = b.name !== undefined ? str(b.name, 60).trim() : u.name;
  const role = b.role !== undefined ? oneOf(b.role, ROLES, u.role) : u.role;
  if (!name) throw new HttpError(400, 'الاسم مطلوب');
  if (b.newPassword !== undefined) {
    if (!verifyPassword(str(b.password, 200), u.password_hash)) throw new HttpError(400, 'كلمة المرور الحالية غير صحيحة');
    if (str(b.newPassword, 200).length < 8) throw new HttpError(400, 'كلمة المرور الجديدة قصيرة');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.newPassword), u.id);
  }
  db.prepare('UPDATE users SET name = ?, role = ? WHERE id = ?').run(name, role, u.id);
  return json({ user: publicUser({ ...u, name, role }) });
});
