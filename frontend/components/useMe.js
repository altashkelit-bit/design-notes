'use client';
import { useEffect, useState } from 'react';

/** The signed-in user: undefined while loading, null when signed out. */
export function useMe() {
  const [me, setMe] = useState(undefined);
  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((j) => setMe(j.user || null))
      .catch(() => setMe(null));
  }, []);
  return me;
}

export const Loading = ({ text = 'جارٍ التحميل…' }) => <div className="loading">{text}</div>;
