import { db } from '@/lib/db';
import { handle, json, body, str, HttpError } from '@/lib/http';
import { fileAccess, need } from '@/lib/access';
import { serializeFile, deleteFileImages } from '@/lib/files';
import { bump } from '@/lib/db';

export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const a = await fileAccess(req, id);
  return json({ file: serializeFile(id, !!a.user), level: a.level });
});

export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  need(await fileAccess(req, id), 'edit');
  const b = await body(req);
  const name = str(b.name, 200).trim();
  if (name) db.prepare('UPDATE files SET name = ? WHERE id = ?').run(name, id);
  return json({ version: bump(id) });
});

export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const a = await fileAccess(req, id);
  if (!a.user || (a.file.owner_id && a.file.owner_id !== a.user.id && !a.user.is_admin))
    throw new HttpError(403, 'يحذف الملف صاحبه أو مدير الفريق فقط');
  deleteFileImages(id);
  db.prepare('DELETE FROM files WHERE id = ?').run(id);
  return json({ ok: true });
});
