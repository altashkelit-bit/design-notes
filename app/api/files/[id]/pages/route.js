import { db, bump } from '@/lib/db';
import { handle, json, body, str, safeId } from '@/lib/http';
import { fileAccess, need } from '@/lib/access';
import { createPage } from '@/lib/files';

export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  need(await fileAccess(req, id), 'edit');
  const b = await body(req);
  const pageId = createPage({ id: safeId(b.id), fileId: id, name: str(b.name, 200) || 'صفحة' });
  return json({ id: pageId, version: bump(id) });
});

// Reorder: { ids: [pageId, ...] }
export const PUT = handle(async (req, { params }) => {
  const { id } = await params;
  need(await fileAccess(req, id), 'edit');
  const b = await body(req);
  const ids = Array.isArray(b.ids) ? b.ids : [];
  const st = db.prepare('UPDATE pages SET position = ? WHERE id = ? AND file_id = ?');
  db.transaction(() => ids.forEach((pid, i) => st.run(i, String(pid), id)))();
  return json({ version: bump(id) });
});
