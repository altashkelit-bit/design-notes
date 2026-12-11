import { handle, json, HttpError } from '@/lib/http';
import { fileAccess, need } from '@/lib/access';
import { saveImage } from '@/lib/files';

// multipart/form-data: image (Blob), w, h
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  need(await fileAccess(req, id), 'edit');
  const form = await req.formData();
  const f = form.get('image');
  if (!f || typeof f === 'string') throw new HttpError(400, 'لم تُرسل صورة');
  const buf = Buffer.from(await f.arrayBuffer());
  const imageId = saveImage(id, buf, Number(form.get('w')), Number(form.get('h')));
  return json({ id: imageId });
});
