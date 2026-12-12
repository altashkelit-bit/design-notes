# ملاحظات التصميم

نظام مشترك لكتابة الملاحظات الفنية على صور تصاميم الواجهات ومتابعتها بين المصمم والمطور.

- **الواجهة:** Next.js
- **الخادم:** Node.js وExpress
- **قاعدة البيانات:** MongoDB
- **الصور:** تُرفع إلى الـ API وتُخزن داخل MongoDB نفسها، دون أي خدمة تخزين خارجية.

## المزايا

- **ملفات وصفحات:** الصق لقطة الشاشة في الصفحة بـ Ctrl+V.
- **الملاحظات:** ملاحظات مثبتة في موضع دقيق على الصورة، فيها نص وصور وروابط ونوع وحالة، مع ردود من المصمم والمطور.
- **أدوات الرسم:** قلم، قلم تظليل، سهم، مستطيل، دائرة، نص، ممحاة، مع تراجع وإعادة.
- **جدول الملاحظات:** يمكن تعديله مباشرة، وفيه زر للانتقال إلى موضع كل ملاحظة.
- **بيانات مشتركة:** تغييرات كل شخص تظهر عند الآخرين تلقائياً خلال ثوانٍ.
- **حسابات للفريق:**
  - أول حساب يُنشأ هو حساب المدير.
  - يضيف المدير بقية الأعضاء برابط دعوة.
  - كل الأعضاء يرون جميع الملفات ويعدّلونها.
- **مشاركة برابط بدون حساب:** لكل ملف رابط بإحدى ثلاث صلاحيات:
  - **عرض فقط.**
  - **تعليق وردود:** الرد على الملاحظات وتغيير حالتها.
  - **تعديل:** كل شيء.
- **التصدير والاستيراد:** PDF وWord وملف المشروع (‎.json)، ويمكن استيراد ملف المشروع لاحقاً.

## البنية

```
frontend/   واجهة Next.js، وتمرر كل طلبات /api إلى الخادم
  app/                    الصفحات: الرئيسية، الدخول، التسجيل، /f/[id]، /s/[token]
  components/editor/      محرك المحرر والمزامنة مع الخادم
backend/    خادم Express
  src/routes/             المصادقة والفريق، الملفات والصفحات والملاحظات والردود والصور
  src/lib/                الجلسات، الصلاحيات، تخزين الصور في MongoDB
deploy/nginx.conf
docker-compose.yml
```

**مجموعات MongoDB:** `users`، `sessions`، `invites`، `files`، `pages`، `notes`، `replies`، `images`.

**طريقة حفظ الصورة:** مستند في مجموعة `images`، فيه بيانات الصورة الثنائية ونوعها وأبعادها. الحد الأقصى 15 ميجابايت للصورة.

## التشغيل المحلي

المتطلبات: Node.js 18.18 أو أحدث، وMongoDB يعمل محلياً.

```bash
# الخادم
cd backend
npm install
MONGO_URL=mongodb://127.0.0.1:27017 npm run dev     # http://localhost:4000

# الواجهة (في نافذة أخرى)
cd frontend
npm install
npm run dev                                         # http://localhost:3000
```

عند أول فتح ستظهر صفحة إنشاء حساب المدير.

## النشر على خادم خاص (VPS)

### الطريقة الأولى: Docker (مستحسنة)

```bash
git clone https://github.com/altashkelit-bit/design-notes.git
cd design-notes
docker compose up -d --build
```

تُشغَّل ثلاث حاويات:
- `mongo`: قاعدة البيانات، وبياناتها في وحدة التخزين `mongo-data`.
- `api`: خادم Express.
- `web`: واجهة Next.js على `127.0.0.1:3000`.

### ربط الدومين وتفعيل HTTPS

1. انسخ الملف `deploy/nginx.conf` إلى `/etc/nginx/sites-available/design-notes`، وغيّر `server_name` إلى الدومين الخاص بك.
2. فعّل الإعداد:
   ```bash
   ln -s /etc/nginx/sites-available/design-notes /etc/nginx/sites-enabled/
   nginx -t && systemctl reload nginx
   certbot --nginx -d notes.example.com
   ```
3. إعداد `COOKIE_SECURE: "true"` في `docker-compose.yml` يتطلب HTTPS. إذا جرّبت عبر HTTP على عنوان غير localhost، اجعله `"false"` مؤقتاً.

### الإعدادات

**الخادم (`backend`):**

| المتغير | الافتراضي | الوصف |
|---|---|---|
| `MONGO_URL` | `mongodb://127.0.0.1:27017` | عنوان MongoDB |
| `MONGO_DB` | `design_notes` | اسم قاعدة البيانات |
| `PORT` | `4000` | منفذ الخادم |
| `COOKIE_SECURE` | `false` | اجعله `true` خلف HTTPS |
| `MAX_UPLOAD_MB` | `15` | الحد الأقصى لحجم الصورة |

**الواجهة (`frontend`):**

| المتغير | الافتراضي | الوصف |
|---|---|---|
| `API_URL` | `http://localhost:4000` | عنوان خادم Express، ويُقرأ وقت البناء |

### النسخ الاحتياطي

كل البيانات والصور داخل MongoDB:

```bash
docker compose exec mongo mongodump --db design_notes --archive > backup.archive
# الاسترجاع:
docker compose exec -T mongo mongorestore --archive < backup.archive
```
