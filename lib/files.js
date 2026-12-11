import fs from 'node:fs';
import path from 'node:path';
import { db, now, UPLOAD_DIR } from './db';
import { HttpError, uid, str, oneOf, num, TYPES, STATUSES, ROLES } from './http';

const MAX_BYTES = (Number(process.env.MAX_UPLOAD_MB) || 15) * 1024 * 1024;

const parse = (s, d) => {
  try { return JSON.parse(s); } catch { return d; }
};

/** Full file in the shape the editor uses. `member` controls whether share settings are included. */
export function serializeFile(fileId, member) {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!f) return null;
  const pages = db.prepare('SELECT * FROM pages WHERE file_id = ? ORDER BY position, created_at').all(fileId);
  const notes = db.prepare('SELECT * FROM notes WHERE file_id = ? ORDER BY seq').all(fileId);
  const replies = db
    .prepare('SELECT r.* FROM replies r JOIN notes n ON n.id = r.note_id WHERE n.file_id = ? ORDER BY r.created_at')
    .all(fileId);
  const byNote = {};
  for (const r of replies)
    (byNote[r.note_id] ||= []).push({ id: r.id, role: r.author_role, name: r.author_name, text: r.text, created: r.created_at, userId: r.author_user_id });
  const byPage = {};
  for (const n of notes)
    (byPage[n.page_id] ||= []).push({
      id: n.id, seq: n.seq, x: n.x, y: n.y, type: n.type, status: n.status, text: n.text,
      links: parse(n.links, []), images: parse(n.images, []), created: n.created_at, updated: n.updated_at,
      author: { role: n.author_role, name: n.author_name }, replies: byNote[n.id] || [],
    });
  return {
    id: f.id, name: f.name, seq: f.seq, version: f.version, ownerId: f.owner_id,
    created: f.created_at, updated: f.updated_at,
    share: member ? { mode: f.share_mode, token: f.share_token } : undefined,
    pages: pages.map((p) => ({
      id: p.id, name: p.name, imageId: p.image_id, w: p.w, h: p.h,
      drawings: parse(p.drawings, []), notes: byPage[p.id] || [],
    })),
  };
}

export function createFile({ id, name, ownerId }) {
  const t = now();
  const fid = id || uid();
  db.prepare('INSERT INTO files (id, name, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(fid, name, ownerId, t, t);
  return fid;
}

export function createPage({ id, fileId, name, position }) {
  const t = now();
  const pos = position ?? (db.prepare('SELECT COALESCE(MAX(position), -1) + 1 p FROM pages WHERE file_id = ?').get(fileId).p);
  const pid = id || uid();
  db.prepare('INSERT INTO pages (id, file_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(pid, fileId, name, pos, t, t);
  return pid;
}

/** Next note number for the file, assigned atomically on the server so two people never get the same #. */
export function nextSeq(fileId) {
  return db.prepare('UPDATE files SET seq = seq + 1 WHERE id = ? RETURNING seq').get(fileId).seq;
}

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return ['image/png', 'png'];
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (buf.toString('ascii', 0, 4) === 'GIF8') return ['image/gif', 'gif'];
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return ['image/webp', 'webp'];
  return null;
}

export function saveImage(fileId, buf, w, h) {
  if (buf.length > MAX_BYTES) throw new HttpError(413, 'حجم الصورة أكبر من المسموح');
  const kind = sniff(buf);
  if (!kind) throw new HttpError(415, 'صيغة الصورة غير مدعومة');
  const id = uid();
  const filename = `${id}.${kind[1]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
  db.prepare('INSERT INTO images (id, file_id, filename, mime, w, h, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, fileId, filename, kind[0], Math.round(num(w) || 0), Math.round(num(h) || 0), now()
  );
  return id;
}

export function readImage(id) {
  const img = db.prepare('SELECT * FROM images WHERE id = ?').get(id);
  if (!img) return null;
  const p = path.join(UPLOAD_DIR, path.basename(img.filename));
  if (!fs.existsSync(p)) return null;
  return { ...img, buf: fs.readFileSync(p) };
}

export function deleteFileImages(fileId) {
  for (const img of db.prepare('SELECT filename FROM images WHERE file_id = ?').all(fileId)) {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(img.filename))); } catch {}
  }
}

const dataUrlToBuf = (s) => {
  const m = /^data:image\/[a-z+.-]+;base64,(.+)$/i.exec(String(s || ''));
  return m ? Buffer.from(m[1], 'base64') : null;
};

/** Import a project file exported from the single-file version (or from this app). */
export function importLegacy(data, ownerId) {
  const src = data && data.app === 'design-notes' ? data.file : null;
  if (!src || !Array.isArray(src.pages)) throw new HttpError(400, 'هذا ليس ملف مشروع صالحاً');
  const t = now();
  return db.transaction(() => {
    const fileId = createFile({ name: str(src.name, 200) || 'ملف مستورد', ownerId });
    let maxSeq = 0;
    src.pages.forEach((p, i) => {
      const pageId = createPage({ fileId, name: str(p.name, 200) || `صفحة ${i + 1}`, position: i });
      let imageId = null;
      const buf = dataUrlToBuf(p.image);
      if (buf) imageId = saveImage(fileId, buf, p.w, p.h);
      db.prepare('UPDATE pages SET image_id = ?, w = ?, h = ?, drawings = ? WHERE id = ?').run(
        imageId, Math.round(num(p.w) || 0), Math.round(num(p.h) || 0), JSON.stringify(Array.isArray(p.drawings) ? p.drawings : []), pageId
      );
      for (const n of p.notes || []) {
        const seq = Math.max(1, Math.round(num(n.seq) || ++maxSeq));
        maxSeq = Math.max(maxSeq, seq);
        const imgs = (n.images || []).map((s) => dataUrlToBuf(s)).filter(Boolean).map((b) => saveImage(fileId, b));
        const nid = uid();
        db.prepare(
          `INSERT INTO notes (id, file_id, page_id, seq, x, y, type, status, text, links, images, author_name, author_role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          nid, fileId, pageId, seq, num(n.x), num(n.y), oneOf(n.type, TYPES, 'dev'), oneOf(n.status, STATUSES, 'open'),
          str(n.text), JSON.stringify((n.links || []).map((l) => str(l, 2000)).filter(Boolean)), JSON.stringify(imgs),
          str(n.author?.name, 60), oneOf(n.author?.role, ROLES, 'designer'), num(n.created) || t, t
        );
        for (const r of n.replies || []) {
          db.prepare('INSERT INTO replies (id, note_id, author_name, author_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
            uid(), nid, str(r.name, 60), oneOf(r.role, ROLES, 'designer'), str(r.text), num(r.created) || t
          );
        }
      }
    });
    if (!src.pages.length) createPage({ fileId, name: 'صفحة 1', position: 0 });
    db.prepare('UPDATE files SET seq = ? WHERE id = ?').run(Math.max(maxSeq, Math.round(num(src.seq) || 0)), fileId);
    return fileId;
  })();
}
