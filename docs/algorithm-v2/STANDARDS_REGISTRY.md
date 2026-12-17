# ثبت منابع معیارهای V2

بازبینی در ۲۰۲۶-۱۲-۱۶. تاریخ‌های به‌روزرسانی زیر از خود منبع خوانده شده‌اند. خانه بدون تاریخ یعنی تاریخ انتشار یا به‌روزرسانی برای این نسخه از ثبت تأیید نشده است.

## معیارهای پیاده‌شده

| شناسه | نوع | روش و محدودیت | مرجع |
|---|---|---|---|
| technical.title | توصیه رسمی | متن title در DOM. نبود آن یافته تشخیصی است. قواعد ثابت طول استفاده نمی‌شوند. | [Google title links](https://developers.google.com/search/docs/appearance/title-link) |
| technical.description | توصیه رسمی | وجود توضیح متا در DOM. انتخاب snippet در اختیار موتور جست‌وجو است. | [Google snippets](https://developers.google.com/search/docs/appearance/snippet) |
| technical.json-ld-syntax | الزام نحو | خطای JSON.parse در بلوک JSON-LD. بررسی نحو JSON از اعتبار واژگان، ارتباط با محتوا و شرایط Rich Results مستقل است. نبود بلوک خارج از دامنه است. | [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)، [مقدمه Google](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data) |
| indexability.googlebot-meta | الزام مشروط Google | نشانه noindex یا none در متای robots و googlebot. نتیجه محدود به DOM است. Header و مشاهدهٔ خود Google جداگانه لازم‌اند. | [Robots Meta و X-Robots-Tag](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag)، ۲۰۲۶-۰۳-۲۴ |
| crawlability.googlebot-rep | استاندارد و رفتار ارائه‌دهنده | تحلیل Googlebot روی متن اختیاری کاربر، در مسیر و query صفحه. HTTP، منشأ متن و رفتار واقعی ربات تأیید نمی‌شوند. اعلام‌های Sitemap فقط از متن گزارش می‌شوند. | [RFC 9309](https://www.rfc-editor.org/info/rfc9309/)، [Google robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt) |
| indexability.google-index | مشاهده رسمی | URL Inspection برای property دارای مجوز. پوشش فعلی unavailable است. | [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) |
| visibility.google-search | مشاهده رسمی | Search Analytics با ابعاد و بازه مشخص. پوشش فعلی unavailable است. | [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) |
| citations.bing-ai | مشاهده رسمی | دادهٔ تاریخ‌دار استناد در خروجی Bing. پوشش فعلی unavailable است. | [Bing AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c) |

## مشاهده‌های فنی نسخه 2.0.0-preview.2

| شناسه | روش و محدودیت | مرجع |
|---|---|---|
| indexability.canonical-dom | بررسی مقصدهای canonical در head نسبت به base URL و تشخیص تعارض. HTTP Link، وضعیت مقصد و canonical انتخابی موتور نیازمند منبع جدا هستند. | [Google canonicalization](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) |
| crawlability.anchor-targets | شمارش مقصدهای HTTP(S) در نمونه DOM به تفکیک میزبان. نتیجه آزمون سلامت مقصد یا خزش Googlebot نیست. | [Google crawlable links](https://developers.google.com/search/docs/crawling-indexing/links-crawlable) |
| crawlability.navigation-status، crawlability.navigation-redirects | خواندن وضعیت و تعداد ریدایرکت قابل مشاهده در ناوبری متناظر. وضعیت ممکن است افشا نشود و شمارش الزاما کل زنجیره را پوشش نمی‌دهد. | [Google HTTP status](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes)، [Navigation Timing](https://www.w3.org/TR/navigation-timing-2/) |
| technical.browser-ttfb | responseStart نسبت به شروع ناوبری، یک نمونه مرورگر. نتیجه با داده میدانی تجمیعی یا اجرای کنترل‌شده Lighthouse یکی نیست. | [TTFB](https://web.dev/articles/ttfb)، [Web Vitals](https://web.dev/articles/vitals) |
| indexability.sitemap | تطبیق URL در XML واردشده از نوع urlset. Sitemap index بدون فایل فرزند اندازه‌گیری نمی‌شود. | [Sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) |
| indexability.header-robots، crawlability.link-health، technical.vitals-lab، technical.vitals-field | ورودی لازم هنوز متصل نشده است و هر نتیجه وضعیت unavailable دارد. | [Robots headers](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag)، [PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/about) |

## معیارهای در انتظار پیاده‌سازی

| حوزه | روش و نوع مرجع |
|---|---|
| کشف، HTTP و canonical | اندازه‌گیری پاسخ و زنجیره redirect، تحلیل لینک و نرمال‌سازی محافظه‌کارانه URL، ثبت sitemap و canonical انتخاب‌شده در صورت وجود داده رسمی. [Search Central](https://developers.google.com/search/docs)، [Search Essentials](https://developers.google.com/search/docs/essentials)، [Technical requirements](https://developers.google.com/search/docs/essentials/technical) با تاریخ ۲۰۲۵-۱۲-۱۸، [Crawling and Indexing](https://developers.google.com/search/docs/crawling-indexing)، [Bing Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a) |
| تیتر، ALT، لینک، زبان و موبایل | شواهد DOM و امکان دسترسی مقصد. تشخیص نیاز به ALT توصیفی و کیفیت تیتر به زمینه وابسته است. Open Graph و Twitter metadata از نوع نمایش پلتفرمی هستند. [SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)، [HTML](https://html.spec.whatwg.org/)، [Open Graph](https://ogp.me/) |
| JSON-LD، واژگان و قابلیت نمایش | بررسی نحو، تطبیق نوع و property با واژگان نسخه‌دار و قواعد مستقل هر قابلیت Google. تطابق با متن در صورت داشتن شواهد قابل مشاهده. [Schema.org](https://schema.org/)، [Validator](https://validator.schema.org/)، [Google structured data](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data) |
| عملکرد | LCP با مرز خوب ۲٫۵ ثانیه، INP با مرز ۲۰۰ میلی‌ثانیه و CLS با مرز ۰٫۱ در صدک ۷۵ داده میدانی. گزارش آزمایشگاهی مستقل و INP اندازه‌گیری‌نشده خالی است. TTFB و اندازه/درخواست منابع تشخیصی‌اند. [Web Vitals](https://web.dev/articles/vitals) با تاریخ ۲۰۲۴-۱۰-۳۱، [PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/about) |
| کیفیت و GEO | مرتبط بودن، قصد کاربر، پوشش، تازگی، استناد و انسجام با rubric داخلی، متن شاهد و سؤال تعریف‌شده بررسی می‌شوند. اصالت و اعتبار بیرونی به شواهد بیرونی نیاز دارند. استاندارد واحد جهانی GEO ثبت نشده است. [Helpful Content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)، [Google AI optimization](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) با تاریخ ۲۰۲۶-۱۲-۰۲ |
| عامل AI | دسترسی به robots برای OAI-SearchBot جدا از GPTBot ثبت می‌شود. دسترسی با مشاهده استناد تفاوت دارد. [OpenAI Crawlers](https://developers.openai.com/api/docs/bots)، [ChatGPT Search](https://openai.com/index/introducing-chatgpt-search/) |
| عملکرد و استناد خارجی | GSC با property مجاز و محدودیت تجمیع. Bing با قرارداد رسمی قابل تأیید یا واردکردن گزارش خروجی. صفحه معرفی Bing Webmaster API در URL پیشنهادی در این بررسی قابل بازیابی نبود. گزارش AI Performance صدور CSV و Excel را مستند کرده است. [GSC API](https://developers.google.com/webmaster-tools)، [Bing Webmaster API](https://www.bing.com/webmasters/help/webmaster-api-3f9f3c1b)، [Bing AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c) |

هیچ وزن تجربی برای معیارهای این ثبت تأیید نشده است. هشدارهای تشخیصی در نسخه اولیه گزارش می‌شوند و نمره‌ای از آن‌ها استخراج نمی‌شود.

## معیارها و داده‌های جدید preview.3

| حوزه | منبع و محدوده |
|---|---|
| HTTP و سلامت نمونه | [Google HTTP](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes). وضعیت و تغییرمسیر در کاوش WebLens. نمونه حداکثر چهار لینک است. |
| X-Robots-Tag | [Robots Meta و headers](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag). مشاهده خام هدر پاسخ نهایی. تفسیر کامل محدودیت‌های عامل و تاریخ پیاده نشده است. |
| Microdata و RDFa | [Structured Data Overview](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data). ثبت نمونه typeها در DOM. وجود اعلان تایید صحت property یا واجد شرایط بودن Rich Results نیست. |
| Performance | [PSI v5](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed). اندازه‌گیری‌های موجود با دستگاه، URL و زمان منبع. داده جایگزین سطح origin به عنوان داده URL پذیرفته نمی‌شود. |
| Content و GEO | [Helpful Content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) مبنای توصیه. rubric اختصاصی `weblens-content-geo-1` به‌عنوان تحلیل مدل، با شاهد متنی و محدودیت برش. اطمینان مدل آزمایش کالیبراسیون ندارد. |
| Visibility | [Google Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)، [Google URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)، [Bing GetPageQueryStats](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getpagequerystats). ردیف‌های محدود گزارش API، بدون امتیاز آمادگی. |
| Citation experiment | روش داخلی WebLens. ثبت مشاهده به وسیله کاربر، شمارش حضور URL در فهرست منابع ثبت‌شده و تطبیق رشته نام برند. نتیجه آزمایش جای داده رسمی پلتفرم را نمی‌گیرد. |
