import { db } from '@/lib/db';
import { handle, json } from '@/lib/http';
import { requireUser, publicUser } from '@/lib/auth';

export const GET = handle(async () => {
  await requireUser();
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at').all();
  return json({ users: rows.map(publicUser) });
});
