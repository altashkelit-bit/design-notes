import { db } from './db';
import { currentUser } from './auth';
import { HttpError, oneOf, ROLES } from './http';

export const LEVELS = { view: 0, comment: 1, edit: 2 };

/**
 * Work out who is calling and what they may do with a file.
 * Team members (signed in) can edit every file. Guests need the file's share token,
 * sent in the `x-share-token` header (or `?t=` for <img> requests), and get the link's level.
 */
export async function fileAccess(req, fileId) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) throw new HttpError(404, 'الملف غير موجود');
  const user = await currentUser();
  if (user) {
    return { file, user, level: 'edit', actor: { userId: user.id, name: user.name, role: user.role } };
  }
  const url = new URL(req.url);
  const t = req.headers.get('x-share-token') || url.searchParams.get('t');
  if (t && file.share_token && t === file.share_token && file.share_mode !== 'off') {
    let name = '';
    try { name = decodeURIComponent(req.headers.get('x-guest-name') || ''); } catch {}
    const role = oneOf(req.headers.get('x-guest-role'), ROLES, 'developer');
    return { file, user: null, level: file.share_mode, actor: { userId: null, name: name.slice(0, 60) || 'ضيف', role } };
  }
  throw new HttpError(401, 'لا تملك صلاحية الوصول إلى هذا الملف');
}

export function need(access, level) {
  if (LEVELS[access.level] < LEVELS[level]) throw new HttpError(403, 'صلاحيتك على هذا الملف لا تسمح بهذه العملية');
  return access;
}

export async function pageAccess(req, pageId) {
  const p = db.prepare('SELECT * FROM pages WHERE id = ?').get(pageId);
  if (!p) throw new HttpError(404, 'الصفحة غير موجودة');
  return { ...(await fileAccess(req, p.file_id)), page: p };
}

export async function noteAccess(req, noteId) {
  const n = db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId);
  if (!n) throw new HttpError(404, 'الملاحظة غير موجودة');
  return { ...(await fileAccess(req, n.file_id)), note: n };
}
