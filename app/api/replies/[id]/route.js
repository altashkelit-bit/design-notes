import { db, bump } from '@/lib/db';
import { handle, json, HttpError } from '@/lib/http';
import { noteAccess, LEVELS } from '@/lib/access';

// Editors can delete any reply; a signed-in member can always delete their own.
export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const r = db.prepare('SELECT * FROM replies WHERE id = ?').get(id);
  if (!r) throw new HttpError(404, 'الرد غير موجود');
  const a = await noteAccess(req, r.note_id);
  const own = a.user && r.author_user_id === a.user.id;
  if (!own && LEVELS[a.level] < LEVELS.edit) throw new HttpError(403, 'لا يمكنك حذف هذا الرد');
  db.prepare('DELETE FROM replies WHERE id = ?').run(id);
  return json({ version: bump(a.note.file_id) });
});
