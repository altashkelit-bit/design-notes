import { Router } from 'express';
import multer from 'multer';
import { HttpError, wrap, now, str, num, oneOf, safeId, token, TYPES, STATUSES } from '../lib/util.js';
import { requireUser } from '../lib/auth.js';
import { fileAccess, pageAccess, noteAccess, need, LEVELS } from '../lib/access.js';
import {
  bump, nextSeq, createFile, createPage, serializeFile, deleteFile, saveImage, readImage, importProject, MAX_IMAGE_BYTES,
} from '../lib/files.js';

const SHARE_MODES = ['off', 'view', 'comment', 'edit'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });
const cleanLinks = (v) => (Array.isArray(v) ? v.map((l) => str(l, 2000)).filter(Boolean) : []);
const cleanIds = (v) => (Array.isArray(v) ? v.map((x) => str(x, 40)).filter(Boolean) : []);

export default function fileRoutes(db) {
  const r = Router();
  const files = db.collection('files');
  const pages = db.collection('pages');
  const notes = db.collection('notes');
  const replies = db.collection('replies');

  /* ---------- Files ---------- */

  // Every team member sees every file in the workspace.
  r.get('/files', wrap(async (req, res) => {
    requireUser(req);
    const list = await files.find({}).sort({ updatedAt: -1 }).toArray();
    const ids = list.map((f) => f._id);
    const [allPages, allNotes, owners] = await Promise.all([
      pages.find({ fileId: { $in: ids } }).sort({ position: 1 }).toArray(),
      notes.find({ fileId: { $in: ids } }).toArray(),
      db.collection('users').find({ _id: { $in: [...new Set(list.map((f) => f.ownerId).filter(Boolean))] } }).toArray(),
    ]);
    const ownerName = Object.fromEntries(owners.map((u) => [u._id, u.name]));
    res.json({
      files: list.map((f) => {
        const ps = allPages.filter((p) => p.fileId === f._id);
        const ns = allNotes.filter((n) => n.fileId === f._id);
        return {
          id: f._id, name: f.name, owner_id: f.ownerId, owner_name: ownerName[f.ownerId] || null,
          created_at: f.createdAt, updated_at: f.updatedAt,
          pages: ps.length, notes: ns.length, open: ns.filter((n) => n.status !== 'done').length,
          thumb: ps.find((p) => p.imageId)?.imageId || null,
        };
      }),
    });
  }));

  r.post('/files', wrap(async (req, res) => {
    const u = requireUser(req);
    const b = req.body || {};
    const id = await createFile(db, { id: safeId(b.id), name: str(b.name, 200).trim() || 'ملف جديد', ownerId: u._id });
    await createPage(db, { fileId: id, name: 'صفحة 1', position: 0 });
    res.json({ id });
  }));

  r.post('/files/import', wrap(async (req, res) => {
    const u = requireUser(req);
    res.json({ id: await importProject(db, req.body, u._id) });
  }));

  r.get('/files/:id', wrap(async (req, res) => {
    const a = await fileAccess(db, req, req.params.id);
    res.json({ file: await serializeFile(db, a.file._id, !!a.user), level: a.level });
  }));

  r.patch('/files/:id', wrap(async (req, res) => {
    const a = need(await fileAccess(db, req, req.params.id), 'edit');
    const name = str(req.body?.name, 200).trim();
    if (name) await files.updateOne({ _id: a.file._id }, { $set: { name } });
    res.json({ version: await bump(db, a.file._id) });
  }));

  r.delete('/files/:id', wrap(async (req, res) => {
    const a = await fileAccess(db, req, req.params.id);
    if (!a.user || (a.file.ownerId && a.file.ownerId !== a.user._id && !a.user.isAdmin))
      throw new HttpError(403, 'يحذف الملف صاحبه أو مدير الفريق فقط');
    await deleteFile(db, a.file._id);
    res.json({ ok: true });
  }));

  // Cheap check the editor polls to know whether someone else changed the file.
  r.get('/files/:id/version', wrap(async (req, res) => {
    const a = await fileAccess(db, req, req.params.id);
    res.json({ version: a.file.version });
  }));

  // Members only: turn the share link on/off, change its level, or issue a new link (rotate).
  r.patch('/files/:id/share', wrap(async (req, res) => {
    const a = await fileAccess(db, req, req.params.id);
    if (!a.user) throw new HttpError(403, 'إعدادات المشاركة لأعضاء الفريق فقط');
    const b = req.body || {};
    const mode = oneOf(b.mode, SHARE_MODES, a.file.shareMode);
    const t = b.rotate || !a.file.shareToken ? token(18) : a.file.shareToken;
    await files.updateOne({ _id: a.file._id }, { $set: { shareMode: mode, shareToken: t } });
    res.json({ share: { mode, token: t } });
  }));

  // Resolve a share link to its file (used by the /s/[token] page).
  r.get('/share/:token', wrap(async (req, res) => {
    const f = await files.findOne({ shareToken: String(req.params.token), shareMode: { $ne: 'off' } });
    if (!f) throw new HttpError(404, 'الرابط غير صالح أو أُوقف');
    res.json({ fileId: f._id, mode: f.shareMode });
  }));

  /* ---------- Pages ---------- */

  r.post('/files/:id/pages', wrap(async (req, res) => {
    const a = need(await fileAccess(db, req, req.params.id), 'edit');
    const id = await createPage(db, { id: safeId(req.body?.id), fileId: a.file._id, name: str(req.body?.name, 200) || 'صفحة' });
    res.json({ id, version: await bump(db, a.file._id) });
  }));

  // Reorder: { ids: [pageId, ...] }
  r.put('/files/:id/pages', wrap(async (req, res) => {
    const a = need(await fileAccess(db, req, req.params.id), 'edit');
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    await Promise.all(ids.map((pid, i) => pages.updateOne({ _id: String(pid), fileId: a.file._id }, { $set: { position: i } })));
    res.json({ version: await bump(db, a.file._id) });
  }));

  // Any of: name, imageId (+ w, h), drawings
  r.patch('/pages/:id', wrap(async (req, res) => {
    const a = need(await pageAccess(db, req, req.params.id), 'edit');
    const b = req.body || {};
    const set = { updatedAt: now() };
    if (b.name !== undefined) set.name = str(b.name, 200) || a.page.name;
    if (b.imageId !== undefined) {
      if (b.imageId && !(await db.collection('images').findOne({ _id: String(b.imageId), fileId: a.page.fileId }, { projection: { _id: 1 } })))
        throw new HttpError(400, 'صورة غير صالحة');
      set.imageId = b.imageId || null;
      set.w = Math.round(num(b.w) || 0);
      set.h = Math.round(num(b.h) || 0);
    }
    if (b.drawings !== undefined) {
      if (!Array.isArray(b.drawings)) throw new HttpError(400, 'رسوم غير صالحة');
      set.drawings = b.drawings;
    }
    await pages.updateOne({ _id: a.page._id }, { $set: set });
    res.json({ version: await bump(db, a.page.fileId) });
  }));

  r.delete('/pages/:id', wrap(async (req, res) => {
    const a = need(await pageAccess(db, req, req.params.id), 'edit');
    const noteIds = (await notes.find({ pageId: a.page._id }, { projection: { _id: 1 } }).toArray()).map((n) => n._id);
    await replies.deleteMany({ noteId: { $in: noteIds } });
    await notes.deleteMany({ pageId: a.page._id });
    await pages.deleteOne({ _id: a.page._id });
    res.json({ version: await bump(db, a.page.fileId) });
  }));

  /* ---------- Images (stored in MongoDB) ---------- */

  // multipart/form-data: image (file), w, h
  r.post('/files/:id/images', upload.single('image'), wrap(async (req, res) => {
    const a = need(await fileAccess(db, req, req.params.id), 'edit');
    if (!req.file) throw new HttpError(400, 'لم تُرسل صورة');
    res.json({ id: await saveImage(db, a.file._id, req.file.buffer, Number(req.body.w), Number(req.body.h)) });
  }));

  r.get('/images/:id', wrap(async (req, res) => {
    const img = await readImage(db, req.params.id);
    if (!img) throw new HttpError(404, 'الصورة غير موجودة');
    await fileAccess(db, req, img.fileId);
    res.set({ 'content-type': img.mime, 'cache-control': 'private, max-age=31536000, immutable' }).send(img.buf);
  }));

  /* ---------- Notes ---------- */

  r.post('/pages/:id/notes', wrap(async (req, res) => {
    const a = need(await pageAccess(db, req, req.params.id), 'edit');
    const b = req.body || {};
    const fileId = a.page.fileId;
    const t = now();
    const note = {
      _id: safeId(b.id), fileId, pageId: a.page._id, seq: await nextSeq(db, fileId), x: num(b.x), y: num(b.y),
      type: oneOf(b.type, TYPES, 'dev'), status: oneOf(b.status, STATUSES, 'open'), text: str(b.text),
      links: cleanLinks(b.links), images: cleanIds(b.images), author: a.actor, createdAt: t, updatedAt: t,
    };
    await notes.insertOne(note);
    res.json({ id: note._id, seq: note.seq, created: t, author: { name: a.actor.name, role: a.actor.role }, version: await bump(db, fileId) });
  }));

  // Editors can change everything. "comment" guests can only change the status.
  r.patch('/notes/:id', wrap(async (req, res) => {
    const a = need(await noteAccess(db, req, req.params.id), 'comment');
    const b = req.body || {};
    if (LEVELS[a.level] < LEVELS.edit && Object.keys(b).some((k) => k !== 'status')) throw new HttpError(403, 'يمكنك تغيير الحالة فقط');
    const n = a.note;
    const set = { updatedAt: now() };
    if (b.pageId !== undefined) {
      if (!(await pages.findOne({ _id: String(b.pageId), fileId: n.fileId }))) throw new HttpError(400, 'صفحة غير صالحة');
      set.pageId = String(b.pageId);
    }
    if (b.x !== undefined) set.x = num(b.x);
    if (b.y !== undefined) set.y = num(b.y);
    if (b.type !== undefined) set.type = oneOf(b.type, TYPES, n.type);
    if (b.status !== undefined) set.status = oneOf(b.status, STATUSES, n.status);
    if (b.text !== undefined) set.text = str(b.text);
    if (b.links !== undefined) set.links = cleanLinks(b.links);
    if (b.images !== undefined) set.images = cleanIds(b.images);
    await notes.updateOne({ _id: n._id }, { $set: set });
    res.json({ version: await bump(db, n.fileId) });
  }));

  r.delete('/notes/:id', wrap(async (req, res) => {
    const a = need(await noteAccess(db, req, req.params.id), 'edit');
    await replies.deleteMany({ noteId: a.note._id });
    await notes.deleteOne({ _id: a.note._id });
    res.json({ version: await bump(db, a.note.fileId) });
  }));

  /* ---------- Replies ---------- */

  r.post('/notes/:id/replies', wrap(async (req, res) => {
    const a = need(await noteAccess(db, req, req.params.id), 'comment');
    const text = str(req.body?.text, 5000).trim();
    if (!text) throw new HttpError(400, 'الرد فارغ');
    const reply = { _id: safeId(req.body?.id), noteId: a.note._id, fileId: a.note.fileId, author: a.actor, text, createdAt: now() };
    await replies.insertOne(reply);
    res.json({ id: reply._id, created: reply.createdAt, name: a.actor.name, role: a.actor.role, version: await bump(db, a.note.fileId) });
  }));

  // Editors can delete any reply; a signed-in member can always delete their own.
  r.delete('/replies/:id', wrap(async (req, res) => {
    const reply = await replies.findOne({ _id: String(req.params.id) });
    if (!reply) throw new HttpError(404, 'الرد غير موجود');
    const a = await noteAccess(db, req, reply.noteId);
    const own = a.user && reply.author.userId === a.user._id;
    if (!own && LEVELS[a.level] < LEVELS.edit) throw new HttpError(403, 'لا يمكنك حذف هذا الرد');
    await replies.deleteOne({ _id: reply._id });
    res.json({ version: await bump(db, a.note.fileId) });
  }));

  return r;
}
