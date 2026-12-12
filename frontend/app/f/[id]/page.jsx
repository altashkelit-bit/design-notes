'use client';
import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMe, Loading } from '@/components/useMe';
import EditorClient from '@/components/EditorClient';

export default function FilePage() {
  const { id } = useParams();
  const me = useMe();
  const router = useRouter();
  useEffect(() => { if (me === null) router.replace(`/login?next=/f/${id}`); }, [me, id, router]);
  return me ? <EditorClient fileId={id} user={me} /> : <Loading />;
}
