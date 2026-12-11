import { handle, HttpError } from '@/lib/http';
import { fileAccess } from '@/lib/access';
import { readImage } from '@/lib/files';

export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const img = readImage(id);
  if (!img) throw new HttpError(404, 'الصورة غير موجودة');
  await fileAccess(req, img.file_id);
  return new Response(img.buf, {
    headers: { 'content-type': img.mime, 'cache-control': 'private, max-age=31536000, immutable' },
  });
});
