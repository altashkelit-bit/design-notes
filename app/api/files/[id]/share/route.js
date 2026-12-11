import { db } from '@/lib/db';
import { handle, json, body, oneOf, token, HttpError } from '@/lib/http';
import { fileAccess } from '@/lib/access';

const MODES = ['off', 'view', 'comment', 'edit'];

// Members only: turn the share link on/off, change its level, or issue a new link (rotate).
export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  const a = await fileAccess(req, id);
  if (!a.user) throw new HttpError(403, 'إعدادات المشاركة لأعضاء الفريق فقط');
  const b = await body(req);
  const mode = oneOf(b.mode, MODES, a.file.share_mode);
  const t = b.rotate || !a.file.share_token ? token(18) : a.file.share_token;
  db.prepare('UPDATE files SET share_mode = ?, share_token = ? WHERE id = ?').run(mode, t, id);
  return json({ share: { mode, token: t } });
});
