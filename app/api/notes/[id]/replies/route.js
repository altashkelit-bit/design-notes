import { db, bump, now } from '@/lib/db';
import { handle, json, body, str, safeId, HttpError } from '@/lib/http';
import { noteAccess, need } from '@/lib/access';

export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await noteAccess(req, id), 'comment');
  const b = await body(req);
  const text = str(b.text, 5000).trim();
  if (!text) throw new HttpError(400, 'الرد فارغ');
  const rid = safeId(b.id);
  const t = now();
  db.prepare('INSERT INTO replies (id, note_id, author_user_id, author_name, author_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    rid, id, a.actor.userId, a.actor.name, a.actor.role, text, t
  );
  return json({ id: rid, created: t, name: a.actor.name, role: a.actor.role, version: bump(a.note.file_id) });
});
