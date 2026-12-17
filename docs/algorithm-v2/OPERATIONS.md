# اجرای WebLens V2 preview.3

این سند رفتار preview.3 را ثبت می‌کند. برای قابلیت‌های فعلی و تنظیم OAuth به [راهنمای preview.4](PREVIEW_4.md) مراجعه کنید.

## کاوشگر فنی محلی

با Node.js سازگار با WXT، در مخزن اصلی `npm run seo:probe` را اجرا کنید. سرویس به `127.0.0.1:47238` محدود است و یک توکن نشست چاپ می‌کند. در صورت نیاز می‌توان توکن تصادفی حداقل ۳۲ نویسه‌ای را از متغیر `WEBLENS_LOCAL_PROBE_TOKEN` به فرایند داد. در تب سئوی فنی، توکن نشست را وارد کنید. توکن در گزارش و ذخیره‌سازی افزونه ثبت نمی‌شود.

سرویس درخواست بدون کوکی و اعتبارنامهٔ سایت می‌فرستد. فقط HTTP(S) روی پورت پیش‌فرض و مقصد عمومی IPv4 پذیرفته می‌شود. DNS و اعتبار عمومی نشانی برای هر تغییرمسیر بررسی می‌شوند. اتصال با IP همان پاسخ DNS و اعتبارسنجی TLS نام اصلی انجام می‌شود. سقف تغییرمسیر، زمان، اندازه، concurrency و نرخ اعمال می‌شوند. پاسخ HTTPS خام و IP از سمت ابزار WebLens مشاهده می‌شوند و ممکن است با تجربه Googlebot فرق کنند. [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [IANA IPv4 special registries](https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml)

کاوش صفحه، robots.txt و Sitemap هم‌مبدأ را پوشش می‌دهد. از Sitemap Index حداکثر سه فرزند هم‌مبدأ در یک سطح کاوش می‌شوند. پردازش XML با `saxes`، همان نسخهٔ موجود در lockfile، انجام می‌شود و DTD رد می‌شود. آزمون حداکثر دو مقصد داخلی و دو مقصد خارجی اختیاری است. سقف بودجه ممکن است بخشی از نمونه را بدون داده بگذارد. سامانه برای استفاده روی همان دستگاه طراحی شده است.

## اتصال‌ها و داده‌ها

| قابلیت | دسترسی و محدوده |
|---|---|
| PageSpeed | درخواست کاربر برای موبایل یا دسکتاپ به Run PageSpeed. کلید اختیاری است و محدودیت سهمیهٔ حساب Google برقرار است. مقادیر آزمایشگاهی Lighthouse و صدک ۷۵ میدانی سطح همان URL جدا ذخیره می‌شوند. [مستندات API](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed) |
| Google Search Console | توکن کوتاه‌عمر OAuth با scope خواندن Search Console و دارایی دارای دسترسی. محدود به ۱۰۰ ردیف به‌ازای یک بُعد و URL دقیق، برای بازه انتخابی. URL Inspection اختیاری و با همان دارایی اجرا می‌شود. ورود OAuth و تمدید توکن داخل افزونه انجام نمی‌شود. [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) · [URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) |
| Bing Webmaster | کلید API و دارایی تأییدشده. کلید مطابق نمونه قرارداد رسمی GetPageQueryStats فقط در درخواست HTTPS به Bing در query قرار می‌گیرد. کاربر باید آن را مانند رمز نگهداری کند. ردیف‌های پرس‌وجوی URL دریافت می‌شوند. CTR از کلیک و نمایش همان ردیف محاسبه می‌شود. [قرارداد GetPageQueryStats](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getpagequerystats) |
| مدل معنایی | OpenRouter و مدل تنظیم‌شده. متن نمونه محدود، پاسخ JSON، rubric و مدل نسخه‌دار و آزمون وجود نقل‌قول در متن. این آزمون محل شاهد را تأیید می‌کند. تفسیر مدل همچنان برآورد است. |
| آزمایش استناد | آرایه اجراهای ثبت‌شده توسط کاربر با query، platform، model، language، region، date، answer و citations. نتایج براساس شرایط مشترک گروه‌بندی می‌شوند. اجرای خودکار به پلتفرم‌های AI و وارد کردن Bing AI Performance در این مسیر پیاده نشده است. |

## اعتبارسنجی و انتشار

فرمان‌های `npm test`، `npm run test:probe`، `npm run compile` و `npm run build` معیار فنی این پیش‌نمایش‌اند. تست‌های ارائه‌دهنده از پاسخ کنترل‌شده استفاده می‌کنند. آزمون اتصال نیازمند دارایی و اعتبارنامه واقعی است. Benchmark صفحات واقعی و برچسب انسانی هنوز اجرا نشده است. جزئیات وضعیت در [VALIDATION_RESULTS](VALIDATION_RESULTS.md) آمده است.

اسکریپت `node server/extension-smoke.mjs` بیلد MV3 را در پروفایل موقت Playwright باز می‌کند، یک صفحه محلی را با جریان عادی تحلیل می‌کند و نمایش گزارش و تب دیده‌شدن را بررسی می‌کند. Playwright و Chromium سازگار باید در محیط آزمون در دسترس باشند. برای نصب‌های سراسری از `WEBLENS_PLAYWRIGHT_MODULE` و برای Edge از `WEBLENS_CHROMIUM_CHANNEL=msedge` استفاده می‌شود.
