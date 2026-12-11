import { redirect } from 'next/navigation';
import { currentUser, publicUser } from '@/lib/auth';
import HomeClient from '@/components/HomeClient';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect('/login');
  return <HomeClient user={publicUser(user)} />;
}
