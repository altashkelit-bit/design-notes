import { handle, json } from '@/lib/http';
import { fileAccess } from '@/lib/access';

// Cheap check the editor polls to know whether someone else changed the file.
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const a = await fileAccess(req, id);
  return json({ version: a.file.version });
});
