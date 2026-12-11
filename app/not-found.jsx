export default function NotFound() {
  return (
    <div className="auth">
      <div className="auth-card" style={{ textAlign: 'center' }}>
        <h1>الصفحة غير موجودة</h1>
        <p className="sub">ربما حُذف الملف، أو أُوقف رابط المشاركة.</p>
        <a className="btn" href="/">العودة للرئيسية</a>
      </div>
    </div>
  );
}
