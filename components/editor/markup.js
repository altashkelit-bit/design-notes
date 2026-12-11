// Static markup for the editor. Icons are filled in by the engine (data-ic placeholders).
export const EDITOR_HTML = `
<section id="editor">
  <header class="topbar">
    <a class="icon-btn" id="backBtn" href="/" title="كل الملفات"><span data-ic="back"></span></a>
    <button class="icon-btn" id="sideBtn" title="إظهار/إخفاء الصفحات"><span data-ic="sidebar"></span></button>
    <input class="file-name" id="fileName" spellcheck="false" title="اسم الملف">
    <span class="saved" id="saved"></span>
    <span class="level-chip hidden" id="levelChip"></span>
    <span class="spacer"></span>
    <button class="icon-btn" id="helpBtn" title="اختصارات لوحة المفاتيح (?)"><span data-ic="keyboard"></span></button>
    <button class="btn sm hidden" id="shareBtn" title="مشاركة الملف برابط"><span data-ic="share"></span>مشاركة</button>
    <div class="dd">
      <button class="avatar" id="meBtn" title="هويتك في الملاحظات والردود"></button>
      <div class="dd-menu hidden me-menu" id="meMenu">
        <div class="mm-label" id="meLabel">أنا</div>
        <div class="seg" id="roleSeg">
          <button data-role="designer">المصمم</button>
          <button data-role="developer">المطور</button>
        </div>
        <input class="name-in" id="nameIn" placeholder="اسمك">
        <div id="meExtra"></div>
      </div>
    </div>
    <div class="dd">
      <button class="icon-btn" id="exportBtn" title="تصدير"><span data-ic="download"></span></button>
      <div class="dd-menu hidden" id="exportMenu">
        <button data-x="pdf" title="من نافذة الطباعة اختر «حفظ كـ PDF»"><span data-ic="file"></span>PDF</button>
        <button data-x="word" title="ملف ‎.doc يُفتح في Microsoft Word"><span data-ic="file"></span>Word</button>
        <hr>
        <button data-x="json" title="نسخة احتياطية يمكن استيرادها لاحقاً"><span data-ic="share"></span>ملف المشروع (‎.json)</button>
      </div>
    </div>
  </header>
  <div class="layout">
    <aside class="sidebar">
      <div class="side-head">الصفحات<span class="spacer"></span><button class="icon-btn xs" id="addPageBtn" title="صفحة جديدة"><span data-ic="plus"></span></button></div>
      <div class="pages" id="pageList"></div>
      <div class="side-foot" id="sumItem"></div>
    </aside>
    <main class="main" id="main"><div class="loading">جارٍ التحميل…</div></main>
  </div>
</section>`;

export const BODY_HTML = `
<div id="print"></div>
<div id="toast" class="hidden"></div>
<div id="lightbox" class="hidden"><img alt=""></div>
<input type="file" id="filePick" accept="image/*" class="hidden">`;
