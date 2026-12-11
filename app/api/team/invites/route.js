import { db, now } from '@/lib/db';
import { handle, json, token } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

const DAYS = 7;

export const GET = handle(async () => {
  await requireAdmin();
  const rows = db.prepare('SELECT token, created_at, expires_at FROM invites WHERE used_by IS NULL AND expires_at > ? ORDER BY created_at DESC').all(now());
  return json({ invites: rows });
});

export const POST = handle(async () => {
  const admin = await requireAdmin();
  const t = token(18);
  db.prepare('INSERT INTO invites (token, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)').run(t, admin.id, now(), now() + DAYS * 864e5);
  return json({ token: t, expiresAt: now() + DAYS * 864e5 });
});
