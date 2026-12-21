# راه‌اندازی سرور وب‌لنز

این بخش به پروژه Supabase رایگان نیاز دارد. تا وقتی مقادیر زیر تنظیم نشوند، تحلیل افزونه کار می‌کند ولی ذخیره سروری و تب راهکار غیرفعال می‌مانند.

## ۱. پروژه Supabase

1. یک پروژه رایگان بسازید و Billing را فعال نکنید.
2. فایل `supabase/migrations/20261220170000_weblens_platform.sql` را در SQL Editor اجرا کنید. اگر جداول از قبل ساخته شده‌اند، `supabase/migrations/20261221103000_grant_service_role.sql` را هم اجرا کنید تا Function بتواند تحلیل و راهکار را ذخیره کند. این مجوز فقط برای نقش داخلی سرور است و به کلید عمومی داده نمی‌شود.
3. Function با نام `weblens` را از `supabase/functions/weblens` مستقر کنید. فایل‌های `supabase/functions/_shared` هم لازم‌اند.
4. در Secrets تابع این‌ها را بگذارید:
   - `GROQ_API_KEY`
   - `GEMINI_API_KEY`
   - `OPENROUTER_API_KEY`
5. `SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY` را خود Supabase در Function قرار می‌دهد. Service role را در افزونه یا سایت نگذارید.

## ۲. حساب Owner

ثبت‌نام عمومی نقش Owner نمی‌سازد.

1. در Authentication یک کاربر با ایمیل خودتان بسازید و public signup را خاموش کنید.
2. با دسترسی SQL این دستور را اجرا کنید و شناسه کاربر را جایگزین کنید:

```sql
insert into public.profiles (id, role, status)
values ('USER_ID', 'owner', 'active')
on conflict (id) do update set role = 'owner', status = 'active';
```

3. ورود پنل: `https://weblens.ir/admin/`
4. فایل `docs/admin/admin-config.js` را با URL و anon key پروژه پر کنید. این دو مقدار عمومی‌اند. Service role را آنجا نگذارید.

## ۳. بیلد افزونه

در `.env` محلی این دو مقدار را بگذارید و دوباره بیلد کنید:

```
WXT_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
WXT_SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

## مدل‌های رایگان انتخاب‌شده

- Groq متن: `openai/gpt-oss-120b` چون مدل متنی اصلی است و در سهمیه رایگان فهرست شده. تصویر را پشتیبانی نمی‌کند.
- Groq تصویر: `qwen/qwen3.8-27b` چون ورودی تصویر دارد و در جدول سهمیه رایگان Groq آمده است.
- Gemini: `gemini-3.5-flash-lite` چون در Free Tier ورودی و خروجی رایگان است و تصویر را می‌پذیرد.
- OpenRouter: `openrouter/free` برای متن و `google/gemma-4-26b-a4b-it:free` برای تصویر. فقط مدل‌هایی پذیرفته می‌شوند که شناسه‌شان رایگان باشد.

اگر مدلی حذف شد، فقط جایگزین رایگان فهرست‌شده استفاده شود.
