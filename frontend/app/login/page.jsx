'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMe, Loading } from '@/components/useMe';
import AuthForm from '@/components/AuthForm';

export default function LoginPage() {
  const me = useMe();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [next, setNext] = useState('/');
  useEffect(() => {
    setNext(new URLSearchParams(location.search).get('next') || '/');
    fetch('/api/auth/register').then((r) => r.json()).then((s) => {
      if (s.firstUser) router.replace('/register');
      else setReady(true);
    });
  }, [router]);
  useEffect(() => { if (me) router.replace('/'); }, [me, router]);
  return ready && me === null ? <AuthForm mode="login" next={next} /> : <Loading />;
}
