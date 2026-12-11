import { db } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

export const DELETE = handle(async (req, { params }) => {
  await requireAdmin();
  const { token } = await params;
  db.prepare('DELETE FROM invites WHERE token = ? AND used_by IS NULL').run(token);
  return json({ ok: true });
});
