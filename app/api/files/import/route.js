import { handle, json, body } from '@/lib/http';
import { requireUser } from '@/lib/auth';
import { importLegacy } from '@/lib/files';

export const POST = handle(async (req) => {
  const u = await requireUser();
  const id = importLegacy(await body(req), u.id);
  return json({ id });
});
