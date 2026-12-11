import { redirect } from 'next/navigation';
import { currentUser, userCount, validInvite } from '@/lib/auth';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function RegisterPage({ searchParams }) {
  const sp = await searchParams;
  if (await currentUser()) redirect('/');
  const invite = typeof sp.invite === 'string' ? sp.invite : '';
  return <AuthForm mode="register" firstUser={userCount() === 0} invite={invite} inviteValid={!!validInvite(invite)} />;
}
