import { redirect } from 'next/navigation';
import { currentUser, userCount } from '@/lib/auth';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  if (await currentUser()) redirect('/');
  const first = userCount() === 0;
  if (first) redirect('/register');
  return <AuthForm mode="login" next={typeof sp.next === 'string' ? sp.next : '/'} />;
}
