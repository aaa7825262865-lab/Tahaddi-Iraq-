import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://xlrqnpsrprgxtgnbpmph.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZKKXJyfv7aKPqfe5iiMoMA_zDPcyoHj";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);
const authView = $("auth-view");
const homeView = $("home-view");
const form = $("auth-form");
const message = $("message");
let mode = "signup";
let currentUser = null;

$("year").textContent = new Date().getFullYear();

function showMessage(text, kind = "") {
  message.textContent = text;
  message.className = `message ${kind}`.trim();
}
function setMode(nextMode) {
  mode = nextMode;
  const signup = mode === "signup";
  $("tab-signup").classList.toggle("active", signup);
  $("tab-login").classList.toggle("active", !signup);
  $("auth-title").textContent = signup ? "أنشئ حسابك" : "مرحباً بعودتك";
  $("auth-description").textContent = signup ? "سجّل بالبريد الإلكتروني للبدء." : "أدخل بياناتك للعودة إلى حسابك.";
  $("name-label").classList.toggle("hidden", !signup);
  $("display-name").required = signup;
  $("password").autocomplete = signup ? "new-password" : "current-password";
  $("submit-auth").textContent = signup ? "إنشاء الحساب" : "تسجيل الدخول";
  $("forgot-password").classList.toggle("hidden", signup);
  showMessage("");
}
function showAuth() {
  currentUser = null;
  authView.classList.remove("hidden");
  homeView.classList.add("hidden");
}
async function showHome(user) {
  currentUser = user;
  authView.classList.add("hidden");
  homeView.classList.remove("hidden");
  $("player-email").textContent = user.email || "";
  $("player-name").textContent = user.user_metadata?.display_name || "لاعبنا";
  $("referral-code").textContent = "جارٍ التحميل…";

  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, referral_code")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    $("referral-code").textContent = "تعذّر التحميل";
    console.error("Profile read failed:", error.message);
    return;
  }
  if (data) {
    $("player-name").textContent = data.display_name || user.user_metadata?.display_name || "لاعبنا";
    $("referral-code").textContent = data.referral_code || "غير متوفر";
  } else {
    $("referral-code").textContent = "لم يُنشأ الملف الشخصي";
  }
}

$("tab-signup").addEventListener("click", () => setMode("signup"));
$("tab-login").addEventListener("click", () => setMode("login"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("email").value.trim();
  const password = $("password").value;
  const displayName = $("display-name").value.trim();
  const button = $("submit-auth");

  if (!email || !password || password.length < 8 || (mode === "signup" && !displayName)) {
    showMessage("أكمل الحقول المطلوبة. كلمة المرور يجب أن تكون 8 أحرف على الأقل.", "error");
    return;
  }

  button.disabled = true;
  button.textContent = "يرجى الانتظار…";
  showMessage("");

  try {
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName } }
      });
      if (error) throw error;

      if (data.session && data.user) {
        await showHome(data.user);
      } else {
        showMessage("تم إرسال طلب إنشاء الحساب. افحص بريدك الإلكتروني لتأكيد الحساب، ثم ارجع وسجّل الدخول.", "success");
        setMode("login");
        $("email").value = email;
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error("لم يتم إرجاع بيانات المستخدم.");
      await showHome(data.user);
    }
  } catch (error) {
    console.error("Authentication error:", error);
    showMessage(error.message || "تعذّر إكمال العملية. حاول مرة أخرى.", "error");
  } finally {
    button.disabled = false;
    button.textContent = mode === "signup" ? "إنشاء الحساب" : "تسجيل الدخول";
  }
});

$("forgot-password").addEventListener("click", async () => {
  const email = $("email").value.trim();
  if (!email) {
    showMessage("اكتب بريدك الإلكتروني أولاً.", "error");
    return;
  }
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) throw error;
    showMessage("إذا كان البريد مسجلاً، ستصلك رسالة لاستعادة كلمة المرور.", "success");
  } catch (error) {
    showMessage(error.message || "تعذّر إرسال رابط الاستعادة.", "error");
  }
});

$("signout").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    showMessage(error.message, "error");
    return;
  }
  setMode("login");
  showAuth();
});

supabase.auth.onAuthStateChange((_event, session) => {
  if (session?.user) {
    showHome(session.user);
  } else if (currentUser) {
    showAuth();
  }
});

const { data: sessionData } = await supabase.auth.getSession();
if (sessionData.session?.user) {
  await showHome(sessionData.session.user);
} else {
  setMode("signup");
  showAuth();
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW registration failed:", err));
  });
}
