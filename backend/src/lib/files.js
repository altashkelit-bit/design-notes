import { HttpError, now, uid, str, oneOf, num, TYPES, STATUSES, ROLES } from './util.js';

export const MAX_IMAGE_BYTES = (Number(process.env.MAX_UPLOAD_MB) || 15) * 1024 * 1024;

/** Increase the file's version so other open editors know to refresh. Returns the new version. */
export async function bump(db, fileId) {
  const f = await db
    .collection('files')
    .findOneAndUpdate({ _id: fileId }, { $inc: { version: 1 }, $set: { updatedAt: now() } }, { returnDocument: 'after' });
  return f ? f.version : 0;
}

/** Next note number for the file, assigned atomically so two people never get the same #. */
export async function nextSeq(db, fileId) {
  const f = await db.collection('files').findOneAndUpdate({ _id: fileId }, { $inc: { seq: 1 } }, { returnDocument: 'after' });
  return f.seq;
}

export async function createFile(db, { id, name, ownerId }) {
  const t = now();
  const file = { _id: id || uid(), name, ownerId, seq: 0, version: 1, shareToken: null, shareMode: 'off', createdAt: t, updatedAt: t };
  await db.collection('files').insertOne(file);
  return file._id;
}

export async function createPage(db, { id, fileId, name, position }) {
  let pos = position;
  if (pos == null) {
    const last = await db.collection('pages').find({ fileId }).sort({ position: -1 }).limit(1).toArray();
    pos = last.length ? last[0].position + 1 : 0;
  }
  const t = now();
  const page = { _id: id || uid(), fileId, name, position: pos, imageId: null, w: 0, h: 0, drawings: [], createdAt: t, updatedAt: t };
  await db.collection('pages').insertOne(page);
  return page._id;
}

/** Full file in the shape the editor uses. `member` controls whether share settings are included. */
export async function serializeFile(db, fileId, member) {
  const f = await db.collection('files').findOne({ _id: fileId });
  if (!f) return null;
  const [pages, notes, replies] = await Promise.all([
    db.collection('pages').find({ fileId }).sort({ position: 1, createdAt: 1 }).toArray(),
    db.collection('notes').find({ fileId }).sort({ seq: 1 }).toArray(),
    db.collection('replies').find({ fileId }).sort({ createdAt: 1 }).toArray(),
  ]);
  const byNote = {};
  for (const r of replies)
    (byNote[r.noteId] ||= []).push({ id: r._id, role: r.author.role, name: r.author.name, userId: r.author.userId, text: r.text, created: r.createdAt });
  const byPage = {};
  for (const n of notes)
    (byPage[n.pageId] ||= []).push({
      id: n._id, seq: n.seq, x: n.x, y: n.y, type: n.type, status: n.status, text: n.text,
      links: n.links || [], images: n.images || [], created: n.createdAt, updated: n.updatedAt,
      author: { role: n.author.role, name: n.author.name }, replies: byNote[n._id] || [],
    });
  return {
    id: f._id, name: f.name, seq: f.seq, version: f.version, ownerId: f.ownerId, created: f.createdAt, updated: f.updatedAt,
    share: member ? { mode: f.shareMode, token: f.shareToken } : undefined,
    pages: pages.map((p) => ({
      id: p._id, name: p.name, imageId: p.imageId, w: p.w, h: p.h, drawings: p.drawings || [], notes: byPage[p._id] || [],
    })),
  };
}

/** Delete a file with everything inside it, images included. */
export async function deleteFile(db, fileId) {
  await Promise.all([
    db.collection('replies').deleteMany({ fileId }),
    db.collection('notes').deleteMany({ fileId }),
    db.collection('pages').deleteMany({ fileId }),
    db.collection('images').deleteMany({ fileId }),
  ]);
  await db.collection('files').deleteOne({ _id: fileId });
}

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Images are stored inside MongoDB itself (binary field), never in an external bucket. */
export async function saveImage(db, fileId, buf, w, h) {
  if (buf.length > MAX_IMAGE_BYTES) throw new HttpError(413, 'حجم الصورة أكبر من المسموح');
  const mime = sniff(buf);
  if (!mime) throw new HttpError(415, 'صيغة الصورة غير مدعومة');
  const img = {
    _id: uid(), fileId, mime, size: buf.length, data: buf,
    w: Math.round(num(w) || 0), h: Math.round(num(h) || 0), createdAt: now(),
  };
  await db.collection('images').insertOne(img);
  return img._id;
}

export async function readImage(db, id) {
  const img = await db.collection('images').findOne({ _id: String(id) });
  if (!img) return null;
  const d = img.data;
  return { ...img, buf: Buffer.isBuffer(d) ? d : Buffer.from(d.buffer) };
}

const dataUrlToBuf = (s) => {
  const m = /^data:image\/[a-z+.-]+;base64,(.+)$/i.exec(String(s || ''));
  return m ? Buffer.from(m[1], 'base64') : null;
};

/** Import a project file exported from this app or from the earlier single-file version. */
export async function importProject(db, data, ownerId) {
  const src = data && data.app === 'design-notes' ? data.file : null;
  if (!src || !Array.isArray(src.pages)) throw new HttpError(400, 'هذا ليس ملف مشروع صالحاً');
  const t = now();
  const fileId = await createFile(db, { name: str(src.name, 200) || 'ملف مستورد', ownerId });
  try {
    let maxSeq = 0;
    for (const [i, p] of src.pages.entries()) {
      const pageId = await createPage(db, { fileId, name: str(p.name, 200) || `صفحة ${i + 1}`, position: i });
      const buf = dataUrlToBuf(p.image);
      const imageId = buf ? await saveImage(db, fileId, buf, p.w, p.h) : null;
      await db.collection('pages').updateOne(
        { _id: pageId },
        { $set: { imageId, w: Math.round(num(p.w) || 0), h: Math.round(num(p.h) || 0), drawings: Array.isArray(p.drawings) ? p.drawings : [] } }
      );
      for (const n of p.notes || []) {
        const seq = Math.max(1, Math.round(num(n.seq) || maxSeq + 1));
        maxSeq = Math.max(maxSeq, seq);
        const images = [];
        for (const s of n.images || []) {
          const b = dataUrlToBuf(s);
          if (b) images.push(await saveImage(db, fileId, b));
        }
        const noteId = uid();
        await db.collection('notes').insertOne({
          _id: noteId, fileId, pageId, seq, x: num(n.x), y: num(n.y),
          type: oneOf(n.type, TYPES, 'dev'), status: oneOf(n.status, STATUSES, 'open'), text: str(n.text),
          links: (n.links || []).map((l) => str(l, 2000)).filter(Boolean), images,
          author: { userId: null, name: str(n.author?.name, 60), role: oneOf(n.author?.role, ROLES, 'designer') },
          createdAt: num(n.created) || t, updatedAt: t,
        });
        const replies = (n.replies || []).map((r) => ({
          _id: uid(), noteId, fileId, text: str(r.text, 5000),
          author: { userId: null, name: str(r.name, 60), role: oneOf(r.role, ROLES, 'designer') },
          createdAt: num(r.created) || t,
        }));
        if (replies.length) await db.collection('replies').insertMany(replies);
      }
    }
    if (!src.pages.length) await createPage(db, { fileId, name: 'صفحة 1', position: 0 });
    await db.collection('files').updateOne({ _id: fileId }, { $set: { seq: Math.max(maxSeq, Math.round(num(src.seq) || 0)) } });
    return fileId;
  } catch (e) {
    await deleteFile(db, fileId); // don't leave a half-imported file behind
    throw e;
  }
}
