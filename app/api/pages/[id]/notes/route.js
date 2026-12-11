import { db, bump, now } from '@/lib/db';
import { handle, json, body, str, num, oneOf, safeId, TYPES, STATUSES } from '@/lib/http';
import { pageAccess, need } from '@/lib/access';
import { nextSeq } from '@/lib/files';

export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const a = need(await pageAccess(req, id), 'edit');
  const b = await body(req);
  const fileId = a.page.file_id;
  const t = now();
  const noteId = safeId(b.id);
  const seq = db.transaction(() => {
    const s = nextSeq(fileId);
    db.prepare(
      `INSERT INTO notes (id, file_id, page_id, seq, x, y, type, status, text, links, images, author_user_id, author_name, author_role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      noteId, fileId, id, s, num(b.x), num(b.y), oneOf(b.type, TYPES, 'dev'), oneOf(b.status, STATUSES, 'open'),
      str(b.text), JSON.stringify(Array.isArray(b.links) ? b.links.map((l) => str(l, 2000)) : []),
      JSON.stringify(Array.isArray(b.images) ? b.images.map((x) => str(x, 40)) : []),
      a.actor.userId, a.actor.name, a.actor.role, t, t
    );
    return s;
  })();
  return json({ id: noteId, seq, created: t, author: { name: a.actor.name, role: a.actor.role }, version: bump(fileId) });
});
