'use client';
import { useEffect, useState, useCallback } from 'react';

const ROLES = { designer: 'مصمم', developer: 'مطور' };
const DF = new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { year: 'numeric', month: 'short', day: 'numeric' });
const plural = (n, one, two, few, many) => (n === 0 ? `لا ${many}` : n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);

const Icon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M1 21a8 8 0 0 1 16 0M17 4a4 4 0 0 1 0 8M23 21a8 8 0 0 0-5-7.4"/>',
  out: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
};

async function call(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j;
}

function Modal({ children, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {children}
    </div>
  );
}

function Ask({ title, text, value = '', ok = 'حفظ', danger, input = true, onDone }) {
  const [v, setV] = useState(value);
  const close = useCallback(() => onDone(null), [onDone]);
  return (
    <Modal onClose={close}>
      <form className="modal" onSubmit={(e) => { e.preventDefault(); onDone(input ? v.trim() || null : true); }}>
        <h3>{title}</h3>
        {text && <p>{text}</p>}
        {input && <input autoFocus value={v} onChange={(e) => setV(e.target.value)} />}
        <div className="acts">
          <button className={`btn ${danger ? 'danger' : 'primary'}`} autoFocus={!input}>{ok}</button>
          <button type="button" className="btn" onClick={close}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}

function Team({ me, onClose }) {
  const [users, setUsers] = useState([]);
  const [link, setLink] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => call('GET', '/api/team/users').then((j) => setUsers(j.users)), []);
  useEffect(() => { load(); }, [load]);
  async function invite() {
    const j = await call('POST', '/api/team/invites');
    const l = `${location.origin}/register?invite=${j.token}`;
    setLink(l);
    try { await navigator.clipboard.writeText(l); setMsg('تم نسخ رابط الدعوة'); } catch { setMsg(''); }
  }
  async function remove(u) {
    if (!confirm(`إزالة ${u.name} من الفريق؟`)) return;
    await call('DELETE', `/api/team/users/${u.id}`);
    load();
  }
  return (
    <Modal onClose={onClose}>
      <div className="modal team">
        <h3>الفريق</h3>
        <p>كل أعضاء الفريق يرون جميع الملفات ويعدّلونها.</p>
        <ul>
          {users.map((u) => (
            <li key={u.id}>
              <div className={`avatar ${u.role === 'developer' ? 'dev' : ''}`}>{u.name[0]}</div>
              <div style={{ flex: 1 }}>
                <b>{u.name}</b> <small>· {ROLES[u.role]}{u.isAdmin ? ' · مدير' : ''}</small>
                <div><small dir="ltr">{u.email}</small></div>
              </div>
              {me.isAdmin && u.id !== me.id && (
                <button className="icon-btn" title="إزالة من الفريق" onClick={() => remove(u)}><Icon d={I.trash} /></button>
              )}
            </li>
          ))}
        </ul>
        {me.isAdmin && (
          <>
            {link && (
              <div className="share-link"><input readOnly value={link} onFocus={(e) => e.target.select()} /></div>
            )}
            {msg && <p style={{ margin: '0 0 10px' }}>{msg}، وهو صالح لمدة 7 أيام ولشخص واحد.</p>}
          </>
        )}
        <div className="acts">
          {me.isAdmin && <button className="btn primary" onClick={invite}><Icon d={I.link} />رابط دعوة جديد</button>}
          <button className="btn" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </Modal>
  );
}

export default function HomeClient({ user }) {
  const [files, setFiles] = useState(null);
  const [ask, setAsk] = useState(null);
  const [menu, setMenu] = useState(false);
  const [team, setTeam] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(() => call('GET', '/api/files').then((j) => setFiles(j.files)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const c = () => setMenu(false);
    addEventListener('click', c);
    return () => removeEventListener('click', c);
  }, []);
  const flash = (t) => { setToast(t); setTimeout(() => setToast(''), 2800); };
  const prompt = (o) => new Promise((res) => setAsk({ ...o, onDone: (v) => { setAsk(null); res(v); } }));

  async function newFile() {
    const name = await prompt({ title: 'ملف جديد', text: 'اكتب اسماً للملف، مثل اسم المشروع أو النظام.', ok: 'إنشاء' });
    if (!name) return;
    const j = await call('POST', '/api/files', { name });
    location.href = `/f/${j.id}`;
  }
  async function importFile() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      try {
        flash('جارٍ الاستيراد…');
        const j = await call('POST', '/api/files/import', JSON.parse(await f.text()));
        location.href = `/f/${j.id}`;
      } catch (e) {
        flash(e.message || 'هذا الملف غير صالح');
      }
    };
    inp.click();
  }
  async function rename(f) {
    const name = await prompt({ title: 'إعادة تسمية الملف', value: f.name });
    if (!name) return;
    await call('PATCH', `/api/files/${f.id}`, { name });
    load();
  }
  async function remove(f) {
    const ok = await prompt({ title: 'حذف الملف؟', text: `سيُحذف «${f.name}» وكل صفحاته وملاحظاته وصوره نهائياً لكل الفريق.`, ok: 'حذف', danger: true, input: false });
    if (!ok) return;
    try { await call('DELETE', `/api/files/${f.id}`); load(); } catch (e) { flash(e.message); }
  }
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    location.href = '/login';
  }

  return (
    <section id="home">
      <div className="wrap">
        <div className="home-top">
          <div className="brand"><div className="logo">!</div>ملاحظات التصميم</div>
          <span className="spacer" />
          <div className="dd">
            <button className={`avatar ${user.role === 'developer' ? 'dev' : ''}`} title={user.name} onClick={(e) => { e.stopPropagation(); setMenu(!menu); }}>
              {user.name[0]}
            </button>
            {menu && (
              <div className="dd-menu user-menu" onClick={(e) => e.stopPropagation()}>
                <div className="who"><b>{user.name}</b> · {ROLES[user.role]}<small dir="ltr">{user.email}</small></div>
                <hr />
                <button className="mm-link" onClick={() => { setMenu(false); setTeam(true); }}><Icon d={I.users} />الفريق{user.isAdmin ? ' والدعوات' : ''}</button>
                <button className="mm-link" onClick={logout}><Icon d={I.out} />تسجيل الخروج</button>
              </div>
            )}
          </div>
        </div>

        <div className="home-head">
          <h1>الملفات</h1>
          <span className="spacer" />
          <button className="btn" onClick={importFile} title="استيراد ملف مشروع (.json) من النسخة السابقة أو من تصدير"><Icon d={I.upload} />استيراد</button>
          <button className="btn primary" onClick={newFile}><Icon d={I.plus} />ملف جديد</button>
        </div>

        {files && !files.length && (
          <>
            <div className="empty-home">
              <h3>لا توجد ملفات بعد</h3>
              <p>أنشئ ملفاً لمشروعك، أو استورد ملف مشروع من النسخة السابقة.</p>
              <button className="btn primary" onClick={newFile}><Icon d={I.plus} />ملف جديد</button>
            </div>
            <div className="howto">
              <div><b>١. الصق الصورة</b>داخل الصفحة اضغط Ctrl+V، أو اسحب الصورة وأفلتها.</div>
              <div><b>٢. ضع ملاحظتك</b>اضغط N ثم انقر على الموضع، أو انقر نقراً مزدوجاً على الصورة.</div>
              <div><b>٣. شارك المطور</b>ادعه إلى الفريق، أو أرسل له رابط مشاركة من داخل الملف.</div>
            </div>
          </>
        )}

        {files && !!files.length && (
          <div className="grid">
            {files.map((f) => (
              <div className="card" key={f.id} onClick={() => (location.href = `/f/${f.id}`)}>
                <div className="thumb" style={f.thumb ? { backgroundImage: `url('/api/images/${f.thumb}')` } : undefined}>
                  {!f.thumb && <Icon d={I.image} size={28} />}
                </div>
                <div className="body">
                  <div className="row">
                    <b title={f.name}>{f.name}</b>
                    <div className="acts" onClick={(e) => e.stopPropagation()}>
                      <button className="icon-btn xs" title="إعادة تسمية" onClick={() => rename(f)}><Icon d={I.edit} /></button>
                      <button className="icon-btn xs" title="حذف" onClick={() => remove(f)}><Icon d={I.trash} /></button>
                    </div>
                  </div>
                  <div className="sub">
                    {plural(f.pages, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة')} · {plural(f.notes, 'ملاحظة واحدة', 'ملاحظتان', 'ملاحظات', 'ملاحظة')}
                    {!!f.open && <> · <span className="o">{f.open} مفتوحة</span></>}
                  </div>
                  <div className="sub faint">آخر تعديل {DF.format(f.updated_at)}{f.owner_name ? ` · ${f.owner_name}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {ask && <Ask {...ask} />}
      {team && <Team me={user} onClose={() => setTeam(false)} />}
      {toast && <div id="toast-home" style={{ position: 'fixed', top: 20, left: '50%', transform: 'translateX(-50%)', background: '#1d1d1b', color: '#fff', padding: '9px 16px', borderRadius: 9, zIndex: 200 }}>{toast}</div>}
    </section>
  );
}
