import { db, bump, now } from '@/lib/db';
import { handle, json, body, str, num, oneOf, TYPES, STATUSES, HttpError } from '@/lib/http';
import { noteAccess, need, LEVELS } from '@/lib/access';

// Editors can change everything. "comment" guests can only change the status.
export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await noteAccess(req, id), 'comment');
  const b = await body(req);
  const n = a.note;
  const keys = Object.keys(b);
  if (LEVELS[a.level] < LEVELS.edit && keys.some((k) => k !== 'status'))
    throw new HttpError(403, 'يمكنك تغيير الحالة فقط');
  const v = {
    page_id: n.page_id, x: n.x, y: n.y, type: n.type, status: n.status, text: n.text, links: n.links, images: n.images,
  };
  if (b.pageId !== undefined) {
    if (!db.prepare('SELECT 1 FROM pages WHERE id = ? AND file_id = ?').get(b.pageId, n.file_id)) throw new HttpError(400, 'صفحة غير صالحة');
    v.page_id = b.pageId;
  }
  if (b.x !== undefined) v.x = num(b.x);
  if (b.y !== undefined) v.y = num(b.y);
  if (b.type !== undefined) v.type = oneOf(b.type, TYPES, n.type);
  if (b.status !== undefined) v.status = oneOf(b.status, STATUSES, n.status);
  if (b.text !== undefined) v.text = str(b.text);
  if (b.links !== undefined) v.links = JSON.stringify(Array.isArray(b.links) ? b.links.map((l) => str(l, 2000)) : []);
  if (b.images !== undefined) v.images = JSON.stringify(Array.isArray(b.images) ? b.images.map((x) => str(x, 40)) : []);
  db.prepare('UPDATE notes SET page_id=?, x=?, y=?, type=?, status=?, text=?, links=?, images=?, updated_at=? WHERE id=?').run(
    v.page_id, v.x, v.y, v.type, v.status, v.text, v.links, v.images, now(), id
  );
  return json({ version: bump(n.file_id) });
});

export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await noteAccess(req, id), 'edit');
  db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  return json({ version: bump(a.note.file_id) });
});
