import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { HttpError } from './lib/util.js';
import { loadUser } from './lib/auth.js';
import authRoutes from './routes/auth.js';
import fileRoutes from './routes/files.js';

/** Build the Express app around a connected MongoDB database. */
export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal'); // behind Next.js / Nginx

  app.use(express.json({ limit: '80mb' })); // project imports carry their images
  app.use(cookieParser());
  app.use((req, res, next) => {
    res.set('cache-control', 'no-store');
    next();
  });
  app.use(loadUser(db));

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', authRoutes(db));
  app.use('/api', fileRoutes(db));
  app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError)
      return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة أكبر من المسموح' : 'رفع غير صالح' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'طلب غير صالح' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'حجم الطلب أكبر من المسموح' });
    console.error(err);
    res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم' });
  });

  return app;
}

/** Indexes the app relies on (safe to run on every start). */
export async function ensureIndexes(db) {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('sessions').createIndex({ userId: 1 }),
    db.collection('files').createIndex({ shareToken: 1 }, { unique: true, partialFilterExpression: { shareToken: { $type: 'string' } } }),
    db.collection('files').createIndex({ updatedAt: -1 }),
    db.collection('pages').createIndex({ fileId: 1, position: 1 }),
    db.collection('notes').createIndex({ fileId: 1, seq: 1 }),
    db.collection('notes').createIndex({ pageId: 1 }),
    db.collection('replies').createIndex({ fileId: 1 }),
    db.collection('replies').createIndex({ noteId: 1 }),
    db.collection('images').createIndex({ fileId: 1 }),
  ]);
}
