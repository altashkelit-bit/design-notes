'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMe, Loading } from '@/components/useMe';
import AuthForm from '@/components/AuthForm';

export default function RegisterPage() {
  const me = useMe();
  const router = useRouter();
  const [st, setSt] = useState(null);
  useEffect(() => {
    const invite = new URLSearchParams(location.search).get('invite') || '';
    fetch(`/api/auth/register?invite=${encodeURIComponent(invite)}`).then((r) => r.json()).then((s) => setSt({ ...s, invite }));
  }, []);
  useEffect(() => { if (me) router.replace('/'); }, [me, router]);
  if (!st || me !== null) return <Loading />;
  return <AuthForm mode="register" firstUser={st.firstUser} invite={st.invite} inviteValid={st.inviteValid} />;
}
