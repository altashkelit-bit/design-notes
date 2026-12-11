import { db } from '@/lib/db';
import { handle, json, body, str, safeId } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import { createFile, createPage } from '@/lib/files';

// Every team member sees every file in the workspace.
export const GET = handle(async () => {
  await requireUser();
  const files = db.prepare(`
    SELECT f.id, f.name, f.owner_id, f.created_at, f.updated_at,
      (SELECT COUNT(*) FROM pages p WHERE p.file_id = f.id) pages,
      (SELECT COUNT(*) FROM notes n WHERE n.file_id = f.id) notes,
      (SELECT COUNT(*) FROM notes n WHERE n.file_id = f.id AND n.status != 'done') open,
      (SELECT p.image_id FROM pages p WHERE p.file_id = f.id AND p.image_id IS NOT NULL ORDER BY p.position LIMIT 1) thumb,
      u.name owner_name
    FROM files f LEFT JOIN users u ON u.id = f.owner_id
    ORDER BY f.updated_at DESC`).all();
  return json({ files });
});

export const POST = handle(async (req) => {
  const u = await requireUser();
  const b = await body(req);
  const name = str(b.name, 200).trim() || 'ملف جديد';
  const id = createFile({ id: safeId(b.id), name, ownerId: u.id });
  createPage({ fileId: id, name: 'صفحة 1', position: 0 });
  return json({ id });
});
