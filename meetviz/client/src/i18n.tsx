import { createContext, ReactNode, useContext, useEffect, useState } from "react";

export type Lang = "en" | "ar"; export type Theme = "dark" | "light";

// Keys are the English UI strings (English is the default and the fallback for anything missing).
const AR: Record<string, string> = {
  // Home
  "Premium video meetings with live data visualization.": "اجتماعات فيديو متميزة مع تصور مباشر للبيانات.",
  "Join as a guest in seconds. No account needed.": "انضم كضيف في ثوانٍ، دون الحاجة إلى حساب.",
  "Your display name": "اسمك المعروض", "e.g. Sara Ahmed": "مثال: سارة أحمد",
  "Start an instant meeting": "ابدأ اجتماعاً فورياً", "Create new meeting as guest": "أنشئ اجتماعاً جديداً كضيف",
  "or join with a code or link": "أو انضم برمز أو رابط", "Meeting code or invitation link": "رمز الاجتماع أو رابط الدعوة",
  "Join meeting": "انضم إلى الاجتماع", "Want to save and manage your meetings?": "هل تريد حفظ اجتماعاتك وإدارتها؟",
  "Create a free account": "أنشئ حساباً مجانياً", "Log in": "تسجيل الدخول", "Sign up": "إنشاء حساب", "Dashboard": "لوحة التحكم", "Log out": "تسجيل الخروج",
  "HD video & audio": "فيديو وصوت عالي الجودة", "Screen sharing": "مشاركة الشاشة", "Virtual table": "طاولة افتراضية", "AI effects": "مؤثرات الذكاء الاصطناعي", "Live dashboards": "لوحات بيانات مباشرة",
  "Enter a valid meeting code or invitation link.": "أدخل رمز اجتماع أو رابط دعوة صالحاً.",
  "Meeting not found. Check the code or link.": "لم يتم العثور على الاجتماع. تحقق من الرمز أو الرابط.",
  "Please enter a display name (1-40 characters).": "الرجاء إدخال اسم معروض (من 1 إلى 40 حرفاً).",
  "Cannot reach the server. Check your connection.": "تعذّر الوصول إلى الخادم. تحقق من اتصالك.",
  "Loading…": "جارٍ التحميل…",
  // Auth
  "Meetings, a shared table and live data dashboards in one place.": "اجتماعات وطاولة مشتركة ولوحات بيانات مباشرة في مكان واحد.",
  "HD video, audio and screen sharing": "فيديو وصوت ومشاركة شاشة بدقة عالية", "AI background and eye-contact effects": "مؤثرات الخلفية وتصحيح النظر بالذكاء الاصطناعي", "Interactive charts synced for everyone": "رسوم تفاعلية متزامنة للجميع",
  "Welcome back": "مرحباً بعودتك", "Log in to manage your meetings.": "سجّل الدخول لإدارة اجتماعاتك.",
  "Email": "البريد الإلكتروني", "Password": "كلمة المرور", "Forgot password?": "نسيت كلمة المرور؟", "Logging in…": "جارٍ تسجيل الدخول…",
  "New to MeetViz?": "جديد في MeetViz؟", "Create an account": "إنشاء حساب", "Just joining a meeting?": "تريد الانضمام لاجتماع فقط؟", "Continue as guest": "المتابعة كضيف",
  "Create your account": "أنشئ حسابك", "Free. Takes less than a minute.": "مجاني ولا يستغرق أكثر من دقيقة.", "Full name": "الاسم الكامل", "Creating account…": "جارٍ إنشاء الحساب…",
  "At least 10 characters, with a letter and a number.": "10 أحرف على الأقل، مع حرف ورقم.", "Already have an account?": "لديك حساب بالفعل؟",
  "Reset your password": "إعادة تعيين كلمة المرور", "Enter your email and we will send you a reset link.": "أدخل بريدك الإلكتروني وسنرسل لك رابط إعادة التعيين.",
  "Send reset link": "إرسال رابط إعادة التعيين", "Sending…": "جارٍ الإرسال…", "Back to log in": "العودة لتسجيل الدخول",
  "Choose a new password": "اختر كلمة مرور جديدة", "Use at least 10 characters, with a letter and a number.": "استخدم 10 أحرف على الأقل، مع حرف ورقم.",
  "New password": "كلمة المرور الجديدة", "Saving…": "جارٍ الحفظ…", "Change password": "تغيير كلمة المرور",
  "Your password has been changed. You can now log in.": "تم تغيير كلمة المرور. يمكنك الآن تسجيل الدخول.", "Go to log in": "الانتقال إلى تسجيل الدخول",
  "This reset link is invalid. Please request a new one.": "رابط إعادة التعيين غير صالح. يرجى طلب رابط جديد.", "Request a new link": "طلب رابط جديد",
  "Too weak": "ضعيفة جداً", "Weak": "ضعيفة", "Fair": "مقبولة", "Good": "جيدة", "Strong": "قوية", "Show": "إظهار", "Hide": "إخفاء",
  "Use at least 10 characters.": "استخدم 10 أحرف على الأقل.", "Include at least one letter and one number.": "أضف حرفاً واحداً ورقماً واحداً على الأقل.",
  "Incorrect email or password.": "البريد الإلكتروني أو كلمة المرور غير صحيحة.", "Too many failed attempts. Please try again in 15 minutes.": "محاولات فاشلة كثيرة. حاول مجدداً بعد 15 دقيقة.",
  "An account with this email already exists. Try logging in.": "يوجد حساب بهذا البريد بالفعل. جرّب تسجيل الدخول.",
  "Please enter your name (1-60 characters).": "الرجاء إدخال اسمك (من 1 إلى 60 حرفاً).", "Please enter a valid email address.": "الرجاء إدخال بريد إلكتروني صالح.",
  "Password must be at least 10 characters.": "يجب ألا تقل كلمة المرور عن 10 أحرف.", "Password must contain at least one letter and one number.": "يجب أن تحتوي كلمة المرور على حرف ورقم على الأقل.",
  "Please choose a less predictable password.": "الرجاء اختيار كلمة مرور أقل توقعاً.",
  "If an account exists for that email, we have sent a password reset link.": "إذا كان هناك حساب لهذا البريد، فقد أرسلنا رابط إعادة تعيين كلمة المرور.",
  "This reset link is invalid or has expired.": "رابط إعادة التعيين غير صالح أو منتهي الصلاحية.", "Too many attempts. Please try again later.": "محاولات كثيرة. حاول لاحقاً.",
  // Dashboard
  "Hello, {name}": "مرحباً، {name}", "Create meetings, share their links, and start them whenever you are ready.": "أنشئ اجتماعاتك وشارك روابطها وابدأها متى شئت.",
  "Overview": "نظرة عامة", "New meeting": "اجتماع جديد", "Join with a code": "الانضمام برمز", "Guest home": "الصفحة الرئيسية",
  "Meeting title, e.g. Weekly project sync": "عنوان الاجتماع، مثال: اجتماع المشروع الأسبوعي", "Create meeting": "إنشاء اجتماع", "Your meetings": "اجتماعاتك",
  "You have no meetings yet. Create your first one above.": "ليس لديك اجتماعات بعد. أنشئ أول اجتماع من الأعلى.", "Untitled meeting": "اجتماع بلا عنوان",
  "Code": "الرمز", "Created": "أُنشئ", "Start": "ابدأ", "Copy link": "نسخ الرابط", "Rename": "إعادة تسمية", "Delete": "حذف", "Confirm delete": "تأكيد الحذف", "Cancel": "إلغاء", "Save": "حفظ",
  "Invitation link copied.": "تم نسخ رابط الدعوة.", "Total meetings": "إجمالي الاجتماعات", "Created this week": "أُنشئ هذا الأسبوع", "Latest meeting": "آخر اجتماع", "None yet": "لا يوجد بعد",
  "Please enter a meeting title (1-80 characters).": "الرجاء إدخال عنوان للاجتماع (من 1 إلى 80 حرفاً).", "Please sign in to continue.": "الرجاء تسجيل الدخول للمتابعة.", "Meeting not found.": "لم يتم العثور على الاجتماع.",
  "You have reached the limit of 50 meetings. Delete one first.": "وصلت إلى حد 50 اجتماعاً. احذف اجتماعاً أولاً.",
  // Meeting
  "Connected": "متصل", "Reconnecting…": "جارٍ إعادة الاتصال…", "Connecting…": "جارٍ الاتصال…", "Disconnected": "غير متصل",
  "Copy invitation link": "نسخ رابط الدعوة", "Copied": "تم النسخ", "Participants": "المشاركون", "Mute": "كتم", "Unmute": "إلغاء الكتم",
  "Camera off": "إيقاف الكاميرا", "Camera on": "تشغيل الكاميرا", "Share screen": "مشاركة الشاشة", "Stop sharing": "إيقاف المشاركة", "Data": "البيانات", "Leave": "مغادرة",
  "Grid view": "عرض الشبكة", "Table view": "عرض الطاولة", "Connection lost. Trying to reconnect…": "انقطع الاتصال. جارٍ محاولة إعادة الاتصال…",
  "Meeting ended": "انتهى الاجتماع", "Back to home": "العودة للرئيسية", "You": "أنت", "Guest": "ضيف", "Host": "المضيف", "Remove": "إزالة", "{name}'s screen": "شاشة {name}",
  "You were removed from the meeting by the host.": "أزالك المضيف من الاجتماع.", "You have been disconnected from the meeting.": "تم قطع اتصالك بالاجتماع.",
  "Could not connect to the meeting. Check your network and try again.": "تعذّر الاتصال بالاجتماع. تحقق من الشبكة وحاول مجدداً.",
  "Camera or microphone is unavailable. Allow access in your browser settings.": "الكاميرا أو الميكروفون غير متاح. اسمح بالوصول من إعدادات المتصفح.",
  "Microphone permission denied. You can still join and listen.": "تم رفض إذن الميكروفون. يمكنك الانضمام والاستماع.",
  "Camera permission denied. Others will see your initial instead.": "تم رفض إذن الكاميرا. سيرى الآخرون الحرف الأول من اسمك.",
  "Screen sharing was cancelled or blocked.": "تم إلغاء مشاركة الشاشة أو حظرها.", "Permission denied for microphone.": "تم رفض إذن الميكروفون.", "Permission denied for camera.": "تم رفض إذن الكاميرا.",
  "AI effects are not supported in this browser.": "مؤثرات الذكاء الاصطناعي غير مدعومة في هذا المتصفح.",
  "Live preview": "معاينة مباشرة", "Background": "الخلفية", "None": "بدون", "Blur": "تمويه", "Solid color": "لون ثابت", "Image": "صورة", "Choose image": "اختر صورة",
  "Eye-contact correction": "تصحيح النظر نحو الكاميرا", "Keeps your gaze toward the camera while you read the screen.": "يبقي نظرك متجهاً نحو الكاميرا أثناء قراءة الشاشة.",
  "Status": "الحالة", "Off": "متوقف", "Turn the camera on": "شغّل الكاميرا", "Turn on your camera to preview effects": "شغّل الكاميرا لمعاينة المؤثرات",
  "Loading AI models…": "جارٍ تحميل نماذج الذكاء الاصطناعي…", "Active": "فعّال", "Active · face detected": "فعّال · تم اكتشاف الوجه", "Active · no face found": "فعّال · لم يتم العثور على وجه",
  "Models failed to load. Internet access is required.": "فشل تحميل النماذج. الاتصال بالإنترنت مطلوب.",
  // Workspace
  "Data workspace": "مساحة البيانات", "Live sync": "مزامنة مباشرة", "You control this workspace": "أنت تتحكم بهذه المساحة", "Host allowed everyone to edit": "سمح المضيف للجميع بالتعديل",
  "View only: the host controls this workspace": "للعرض فقط: المضيف يتحكم بهذه المساحة", "Let participants edit": "السماح للمشاركين بالتعديل",
  "Upload CSV / XLSX / JSON": "رفع CSV / XLSX / JSON", "Reading…": "جارٍ القراءة…", "Clear": "مسح", "Connecting to the workspace…": "جارٍ الاتصال بالمساحة…",
  "Upload a dataset to start. Everyone in the meeting will see it instantly.": "ارفع مجموعة بيانات للبدء. سيراها الجميع في الاجتماع فوراً.", "Waiting for the host to share a dataset.": "بانتظار أن يشارك المضيف مجموعة بيانات.",
  "Chart": "الرسم", "Category": "الفئة", "X / value": "X / القيمة", "Y": "Y", "Aggregate": "التجميع", "Bins": "الفئات", "Title": "العنوان", "X label": "تسمية X", "Y label": "تسمية Y",
  "Search": "بحث", "any column": "أي عمود", "Filter column": "عمود التصفية", "(none)": "(لا شيء)", "Min": "الأدنى", "Max": "الأعلى", "Contains": "يحتوي",
  "Export PNG": "تصدير PNG", "Export filtered CSV": "تصدير CSV المُصفّى", "Export report (HTML)": "تصدير التقرير (HTML)", "{a} / {b} rows · {c} columns": "{a} / {b} صفاً · {c} عموداً", "Showing the first 50 rows.": "عرض أول 50 صفاً.",
  "bar": "أعمدة", "line": "خطي", "pie": "دائري", "scatter": "انتشار", "histogram": "مدرج تكراري", "sum": "مجموع", "avg": "متوسط", "count": "عدد",
  "Select the columns for this chart type": "اختر الأعمدة لهذا النوع من الرسوم",
  "Unsupported file type. Upload a CSV, XLSX or JSON file.": "نوع الملف غير مدعوم. ارفع ملف CSV أو XLSX أو JSON.", "File is too large (max 5 MB).": "الملف كبير جداً (الحد الأقصى 5 ميغابايت).",
  "Not connected. Your change was not sent.": "غير متصل. لم يتم إرسال تغييرك.",
  "Switch to light mode": "التبديل إلى الوضع الفاتح", "Switch to dark mode": "التبديل إلى الوضع الداكن", "Switch language": "تبديل اللغة",
};

interface Ctx { lang: Lang; setLang: (l: Lang) => void; theme: Theme; setTheme: (t: Theme) => void; t: (s: string, v?: Record<string, string | number>) => string }
const C = createContext<Ctx>({ lang: "en", setLang: () => {}, theme: "dark", setTheme: () => {}, t: (s) => s });
export const useT = () => useContext(C);

const read = <T extends string>(k: string, ok: T[], d: T): T => { try { const v = localStorage.getItem(k) as T; return ok.includes(v) ? v : d; } catch { return d; } };

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => read("mv-lang", ["en", "ar"], "en"));
  const [theme, setTheme] = useState<Theme>(() => read("mv-theme", ["dark", "light"], "dark"));
  useEffect(() => {
    const d = document.documentElement; d.lang = lang; d.dir = lang === "ar" ? "rtl" : "ltr"; d.dataset.theme = theme;
    try { localStorage.setItem("mv-lang", lang); localStorage.setItem("mv-theme", theme); } catch { /* private mode */ }
  }, [lang, theme]);
  const t = (s: string, v?: Record<string, string | number>) => {
    let out = lang === "ar" ? AR[s] ?? s : s;
    if (v) for (const k of Object.keys(v)) out = out.split("{" + k + "}").join(String(v[k]));
    return out;
  };
  return <C.Provider value={{ lang, setLang, theme, setTheme, t }}>{children}</C.Provider>;
}
