import { db, bump, now } from '@/lib/db';
import { handle, json, body, str, num, HttpError } from '@/lib/http';
import { pageAccess, need } from '@/lib/access';

// Any of: name, imageId (+ w, h), drawings
export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await pageAccess(req, id), 'edit');
  const b = await body(req);
  const p = a.page;
  let { name, image_id, w, h, drawings } = p;
  if (b.name !== undefined) name = str(b.name, 200) || p.name;
  if (b.imageId !== undefined) {
    if (b.imageId && !db.prepare('SELECT 1 FROM images WHERE id = ? AND file_id = ?').get(b.imageId, p.file_id))
      throw new HttpError(400, 'صورة غير صالحة');
    image_id = b.imageId || null;
    w = Math.round(num(b.w) || 0);
    h = Math.round(num(b.h) || 0);
  }
  if (b.drawings !== undefined) {
    if (!Array.isArray(b.drawings)) throw new HttpError(400, 'رسوم غير صالحة');
    drawings = JSON.stringify(b.drawings).slice(0, 5_000_000);
  }
  db.prepare('UPDATE pages SET name = ?, image_id = ?, w = ?, h = ?, drawings = ?, updated_at = ? WHERE id = ?').run(name, image_id, w, h, drawings, now(), id);
  return json({ version: bump(p.file_id) });
});

export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await pageAccess(req, id), 'edit');
  db.prepare('DELETE FROM pages WHERE id = ?').run(id);
  return json({ version: bump(a.page.file_id) });
});
