import { redirect, notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import EditorClient from '@/components/EditorClient';

export const dynamic = 'force-dynamic';

// Shared link: anyone with it can open the file at the link's level, without an account.
export default async function SharedPage({ params }) {
  const { token } = await params;
  const file = db.prepare("SELECT id FROM files WHERE share_token = ? AND share_mode != 'off'").get(token);
  if (!file) notFound();
  if (await currentUser()) redirect(`/f/${file.id}`);
  return <EditorClient fileId={file.id} shareToken={token} />;
}
