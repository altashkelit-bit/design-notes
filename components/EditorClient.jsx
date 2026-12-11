'use client';
import { useEffect, useRef } from 'react';
import { createEditor } from './editor/engine';

export default function EditorClient({ fileId, shareToken = null, user = null }) {
  const ref = useRef(null);
  useEffect(() => {
    const destroy = createEditor(ref.current, { fileId, shareToken, user });
    return destroy;
  }, [fileId, shareToken, user]);
  return <div ref={ref} />;
}
