'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMe, Loading } from '@/components/useMe';
import EditorClient from '@/components/EditorClient';

// Shared link: anyone with it can open the file at the link's level, without an account.
export default function SharedPage() {
  const { token } = useParams();
  const me = useMe();
  const router = useRouter();
  const [fileId, setFileId] = useState(undefined);
  useEffect(() => {
    fetch(`/api/share/${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setFileId(j ? j.fileId : null));
  }, [token]);
  useEffect(() => { if (me && fileId) router.replace(`/f/${fileId}`); }, [me, fileId, router]);
  if (fileId === null) {
    return (
      <div className="auth"><div className="auth-card" style={{ textAlign: 'center' }}>
        <h1>الرابط غير متاح</h1>
        <p className="sub">ربما أُوقفت مشاركة هذا الملف أو تغيّر رابطه. اطلب رابطاً جديداً من صاحب الملف.</p>
      </div></div>
    );
  }
  return fileId && me === null ? <EditorClient fileId={fileId} shareToken={token} /> : <Loading />;
}
