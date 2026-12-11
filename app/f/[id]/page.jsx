import { redirect, notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { currentUser, publicUser } from '@/lib/auth';
import EditorClient from '@/components/EditorClient';

export const dynamic = 'force-dynamic';

export default async function FilePage({ params }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/login?next=/f/${id}`);
  if (!db.prepare('SELECT 1 FROM files WHERE id = ?').get(id)) notFound();
  return <EditorClient fileId={id} user={publicUser(user)} />;
}
