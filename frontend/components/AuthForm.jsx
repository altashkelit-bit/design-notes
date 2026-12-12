'use client';
import { useState } from 'react';

export default function AuthForm({ mode, firstUser = false, invite = '', inviteValid = false, next = '/' }) {
  const register = mode === 'register';
  const [f, setF] = useState({ email: '', password: '', name: '', role: 'designer' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await fetch(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(register ? { ...f, invite } : { email: f.email, password: f.password }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'حدث خطأ');
      location.href = next.startsWith('/') ? next : '/';
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  }

  if (register && !firstUser && !inviteValid) {
    return (
      <div className="auth"><div className="auth-card">
        <div className="brand"><div className="logo">!</div>ملاحظات التصميم</div>
        <h1>التسجيل بالدعوة فقط</h1>
        <p className="sub">اطلب من مدير الفريق رابط دعوة، أو تأكد أن الرابط لم تنتهِ صلاحيته.</p>
        <a className="btn" href="/login">تسجيل الدخول</a>
      </div></div>
    );
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand"><div className="logo">!</div>ملاحظات التصميم</div>
        <h1>{register ? (firstUser ? 'إنشاء حساب المدير' : 'انضم إلى الفريق') : 'تسجيل الدخول'}</h1>
        <p className="sub">
          {register
            ? firstUser
              ? 'أول حساب يُنشأ هو مدير الفريق، ويستطيع دعوة الآخرين.'
              : 'أنشئ حسابك للوصول إلى ملفات الفريق.'
            : 'مرحباً بعودتك.'}
        </p>
        {err && <div className="err">{err}</div>}
        {register && (
          <>
            <label className="field"><span>الاسم</span><input value={f.name} onChange={set('name')} required autoFocus /></label>
            <div className="seg">
              {[['designer', 'مصمم'], ['developer', 'مطور']].map(([k, l]) => (
                <button type="button" key={k} className={f.role === k ? 'on' : ''} onClick={() => setF({ ...f, role: k })}>{l}</button>
              ))}
            </div>
          </>
        )}
        <label className="field"><span>البريد الإلكتروني</span><input type="email" dir="ltr" value={f.email} onChange={set('email')} required autoFocus={!register} /></label>
        <label className="field"><span>كلمة المرور{register ? ' (8 أحرف على الأقل)' : ''}</span><input type="password" dir="ltr" value={f.password} onChange={set('password')} required minLength={register ? 8 : 1} /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'لحظة…' : register ? 'إنشاء الحساب' : 'دخول'}</button>
        {!register && firstUser && (
          <div className="auth-foot">لا توجد حسابات بعد. <a href="/register">أنشئ حساب المدير</a></div>
        )}
        {register && <div className="auth-foot">لديك حساب؟ <a href="/login">سجّل الدخول</a></div>}
      </form>
    </div>
  );
}
