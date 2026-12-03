# تطبيق تحدّي العراق – Android / React Native

هذا مجلد التطبيق الأصلي باستخدام Expo وReact Native، منفصل عن نسخة الويب التجريبية الموجودة في جذر المستودع.

## الإعداد المحلي

1. انسخ `.env.example` إلى `.env` داخل هذا المجلد.
2. ثبّت Node.js LTS ثم نفّذ `npm install`.
3. شغّل `npx expo start` وافتح المشروع عبر Expo Go أو development build.
4. لإنتاج APK تجريبي: `npx eas-cli build --platform android --profile preview` بعد تسجيل الدخول إلى حساب Expo وربط المشروع باستخدام `npx eas-cli init`.

## Supabase

يستخدم التطبيق عنوان المشروع ومفتاح النشر العام فقط. لا تضع `service_role` أو أي مفتاح سري في تطبيق الهاتف أو GitHub.

عنوان إعادة توجيه OAuth للتطبيق: `tahaddiiraq://auth/callback`. أضفه إلى Authentication → URL Configuration → Additional Redirect URLs في Supabase قبل اختبار Google وFacebook على الهاتف.

تسجيل الهاتف يستخدم رمز SMS عبر Supabase Auth، ولن يعمل حتى تفعيل Phone provider وإعداد مزود SMS في Supabase.

## الحالة الحالية

- شاشة تسجيل وإنشاء حساب بالبريد الإلكتروني.
- مسارات Google وFacebook عبر OAuth وdeep link.
- مسار OTP للهاتف العراقي (+964) بعد تفعيل SMS.
- لوحة لاعب تقرأ الملف الشخصي والأرصدة من Supabase.
- المسابقات تبقى مغلقة في الواجهة إلى حين تدقيق منطقها واختباره؛ لا توجد معالجة جوائز أو سحب في هذا الإصدار الأولي.

هذا أساس تطبيق قابل للتطوير والاختبار، وليس إصداراً جاهزاً للنشر التجاري بعد.
