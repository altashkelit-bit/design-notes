import { db } from '@/lib/db';
import { handle, json, HttpError } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const DELETE = handle(async (req, { params }) => {
  const admin = await requireAdmin();
  const { id } = await params;
  if (id === admin.id) throw new HttpError(400, 'لا يمكنك حذف حسابك');
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return json({ ok: true });
});
