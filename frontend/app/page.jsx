'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useMe, Loading } from '@/components/useMe';
import HomeClient from '@/components/HomeClient';

export default function Home() {
  const me = useMe();
  const router = useRouter();
  useEffect(() => { if (me === null) router.replace('/login'); }, [me, router]);
  return me ? <HomeClient user={me} /> : <Loading />;
}
