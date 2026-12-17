# Diagnostics سرویس‌ها

در افزونه تب **اتصال‌ها** را باز کنید، ورودی همان سرویس را وارد کنید و «آزمون اتصال» را بزنید. Credentials برای همان درخواست در حافظه استفاده و فیلد پس از آزمون پاک می‌شود. پاسخ خام، کلید، توکن یا دادهٔ حساب در ذخیره‌سازی Diagnostics ثبت نمی‌شوند. تنها زمان آخرین موفقیت هر سرویس در محیط محلی مرورگر ذخیره می‌شود. زمان گذشته تضمین اعتبار حساب فعلی نیست.

| سرویس | ورودی و آزمون | قرارداد کنترل‌شده | حساب واقعی این اجرا |
|---|---|---|---|
| Google Search Console | توکن فقط‌خواندنی، دارایی و URL مجاز. گزارش تاریخ یک بازهٔ کوتاه | درخواست Search Analytics و نتیجهٔ خالی/دارای ردیف آزموده شد | NOT VERIFIED |
| Google URL Inspection | همان دارایی و توکن. دریافت مشاهدهٔ ایندکس جدا از پاسخ جست‌وجو | مسیر درخواست، جداسازی خطا و پاسخ محدودشده آزموده شد | NOT VERIFIED |
| Bing Webmaster | کلید API، دارایی ثبت‌شده و URL. اعتبارنامه در query درخواست HTTPS مطابق قرارداد Bing است | درخواست و گردآوری ردیف‌های آمار آزموده شد | NOT VERIFIED |
| CrUX | کلید پروژهٔ فعال CrUX و URL. فرم دستگاه PHONE | انطباق URL و دستگاه و تفکیک صدک میدانی آزموده شد | NOT VERIFIED |
| OpenAI Web Search | کلید API، مدل سازگار و کشور. یک پرسش ثابت، یک بار، با سقف ابزار و خروجی | پاسخ دارای annotation و شکست نرخ آزموده شد | NOT VERIFIED |
| OpenRouter | کلید و مدل. درخواست JSON کوتاه با سقف خروجی | خواندن پاسخ و محدودیت‌های خطا آزموده شد | NOT VERIFIED |

بلوک وضعیت، ورود Credential، احراز هویت، مجوز عملیات، پاسخ API و آخرین موفقیت را جدا نشان می‌دهد. `NOT CONFIGURED` یعنی اعتبارنامه وارد نشده است. `NOT VERIFIED` یعنی آن مرحله تأیید نشده است. ۴۰۱ احراز هویت ردشده، ۴۰۳ منع دسترسی و ۴۲۹ محدودیت نرخ است. موفقیت بدون ردیف به‌عنوان «اتصال موفق با داده خالی» مشخص می‌شود.

آزمون حساب زنده به دسترسی خود کاربر نیاز دارد. ورود خودکار Google در تب دیده‌شدن برای Build ثبت‌شده باقی است. Diagnostics برای قابل تکرار بودن درخواست از Credential همان فرم استفاده می‌کند. کلید را در Git، گزارش، URL صفحه یا گفتگو قرار ندهید. نتیجهٔ موفقیت و زمان آن را بدون اطلاعات حساس به مدرک پذیرش اضافه کنید.

منابع قرارداد [Search Console](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing)، [URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)، [Bing](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getpagequerystats)، [CrUX](https://developer.chrome.com/docs/crux/api) و [OpenAI Web Search](https://developers.openai.com/api/docs/guides/tools-web-search) هستند.
