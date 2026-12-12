import { HttpError, oneOf, ROLES } from './util.js';

export const LEVELS = { view: 0, comment: 1, edit: 2 };

/**
 * Work out who is calling and what they may do with a file.
 * Team members (signed in) can edit every file. Guests need the file's share token,
 * sent in the `x-share-token` header (or `?t=` for <img> requests), and get the link's level.
 */
export async function fileAccess(db, req, fileId) {
  const file = await db.collection('files').findOne({ _id: String(fileId) });
  if (!file) throw new HttpError(404, 'الملف غير موجود');
  if (req.user) {
    return { file, user: req.user, level: 'edit', actor: { userId: req.user._id, name: req.user.name, role: req.user.role } };
  }
  const t = req.get('x-share-token') || req.query.t;
  if (t && file.shareToken && t === file.shareToken && file.shareMode !== 'off') {
    let name = '';
    try { name = decodeURIComponent(req.get('x-guest-name') || ''); } catch {}
    const role = oneOf(req.get('x-guest-role'), ROLES, 'developer');
    return { file, user: null, level: file.shareMode, actor: { userId: null, name: name.slice(0, 60) || 'ضيف', role } };
  }
  throw new HttpError(401, 'لا تملك صلاحية الوصول إلى هذا الملف');
}

export function need(access, level) {
  if (LEVELS[access.level] < LEVELS[level]) throw new HttpError(403, 'صلاحيتك على هذا الملف لا تسمح بهذه العملية');
  return access;
}

export async function pageAccess(db, req, pageId) {
  const page = await db.collection('pages').findOne({ _id: String(pageId) });
  if (!page) throw new HttpError(404, 'الصفحة غير موجودة');
  return { ...(await fileAccess(db, req, page.fileId)), page };
}

export async function noteAccess(db, req, noteId) {
  const note = await db.collection('notes').findOne({ _id: String(noteId) });
  if (!note) throw new HttpError(404, 'الملاحظة غير موجودة');
  return { ...(await fileAccess(db, req, note.fileId)), note };
}
