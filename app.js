import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://xlrqnpsrprgxtgnbpmph.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZKKXJyfv7aKPqfe5iiMoMA_zDPcyoHj";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

const $ = (id) => document.getElementById(id);
const authView = $("auth-view");
const homeView = $("home-view");
const form = $("auth-form");
const message = $("message");
let currentUser = null;

$("year").textContent = new Date().getFullYear();

const musicToggle = $("music-toggle");
let musicContext = null;
let musicNodes = [];
let musicEnabled = false;

function stopAmbientMusic() {
  musicEnabled = false;
  for (const node of musicNodes) {
    try { node.stop(); } catch {}
    try { node.disconnect(); } catch {}
  }
  musicNodes = [];
  if (musicToggle) {
    musicToggle.setAttribute("aria-pressed", "false");
    musicToggle.textContent = "♪ تشغيل الموسيقى";
    musicToggle.setAttribute("aria-label", "تشغيل الموسيقى");
  }
}

async function toggleAmbientMusic() {
  if (musicEnabled) {
    stopAmbientMusic();
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    showMessage("المتصفح لا يدعم تشغيل الموسيقى.", "error");
    return;
  }
  try {
    musicContext ??= new AudioContextClass();
    if (musicContext.state === "suspended") await musicContext.resume();
    const master = musicContext.createGain();
    master.gain.setValueAtTime(0.0001, musicContext.currentTime);
    master.gain.exponentialRampToValueAtTime(0.018, musicContext.currentTime + 1.2);
    master.connect(musicContext.destination);
    const notes = [130.81, 164.81, 196.00, 261.63];
    for (const frequency of notes) {
      const oscillator = musicContext.createOscillator();
      const voice = musicContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      voice.gain.value = frequency === 130.81 ? 0.42 : 0.16;
      oscillator.connect(voice);
      voice.connect(master);
      oscillator.start();
      musicNodes.push(oscillator, voice);
    }
    musicNodes.push(master);
    musicEnabled = true;
    musicToggle.setAttribute("aria-pressed", "true");
    musicToggle.textContent = "♫ إيقاف الموسيقى";
    musicToggle.setAttribute("aria-label", "إيقاف الموسيقى");
  } catch (error) {
    stopAmbientMusic();
    showMessage("تعذّر تشغيل الموسيقى على هذا الجهاز.", "error");
  }
}
musicToggle?.addEventListener("click", toggleAmbientMusic);
window.addEventListener("pagehide", stopAmbientMusic);


function showMessage(text, kind = "") {
  message.textContent = text;
  message.className = `message ${kind}`.trim();
}
function showAuth() {
  currentUser = null;
  authView.classList.remove("hidden");
  homeView.classList.add("hidden");
}
async function showHome(user, notice = "") {
  currentUser = user;
  $("upgrade-phone-auth")?.classList.toggle("hidden", !user.is_anonymous);
  authView.classList.add("hidden");
  homeView.classList.remove("hidden");
  const accountMessage = $("account-message");
  if (accountMessage) {
    accountMessage.textContent = notice;
    accountMessage.classList.toggle("hidden", !notice);
  }
  $("player-phone").textContent = user.phone || user.user_metadata?.phone || "رقم غير متاح";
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
  } else if (data) {
    $("player-name").textContent = data.display_name || user.user_metadata?.display_name || "لاعبنا";
    $("referral-code").textContent = data.referral_code || "غير متوفر";
  } else {
    $("referral-code").textContent = "لم يُنشأ الملف الشخصي";
  }
  await refreshWalletAndVerification(user);
}


let authMethod = null;
let authMode = "login";
function showAuthChooser() {
  authMethod = null;
  $("auth-choices").classList.remove("hidden");
  $("email-auth-panel").classList.add("hidden");
  $("phone-auth-panel").classList.add("hidden");
  $("password-recovery-panel").classList.add("hidden");
  $("auth-back").classList.add("hidden");
  $("auth-title").textContent = "مرحباً بك في تحدّي العراق";
  $("auth-description").textContent = "اختر طريقة التسجيل أو الدخول التي تناسبك.";
  showMessage("");
}

function showPasswordRecovery() {
  authView.classList.remove("hidden");
  homeView.classList.add("hidden");
  $("auth-choices").classList.add("hidden");
  $("email-auth-panel").classList.add("hidden");
  $("phone-auth-panel").classList.add("hidden");
  $("password-recovery-panel").classList.remove("hidden");
  $("auth-back").classList.remove("hidden");
  $("auth-title").textContent = "تعيين كلمة مرور جديدة";
  $("auth-description").textContent = "أدخل كلمة مرور جديدة لحسابك.";
  showMessage("");
}
function chooseAuthMethod(method) {
  authMethod = method;
  if (method === "email") {
    authMode = "login";
    $("email-name-field").classList.add("hidden");
    $("email-submit").textContent = "تسجيل الدخول";
    $("email-forgot-password").classList.remove("hidden");
    $("email-mode-login").classList.add("active");
    $("email-mode-signup").classList.remove("active");
  }
  $("auth-choices").classList.add("hidden");
  $("auth-back").classList.remove("hidden");
  $("password-recovery-panel").classList.add("hidden");
  $("email-auth-panel").classList.toggle("hidden", method !== "email");
  $("phone-auth-panel").classList.toggle("hidden", method !== "phone");
  $("auth-title").textContent = method === "email" ? "البريد الإلكتروني" : "رقم الهاتف";
  $("auth-description").textContent = method === "email"
    ? "استخدم بريدك الإلكتروني وكلمة المرور."
    : "أدخل رقم هاتفك، وسنرسل رمزاً لمرة واحدة لتسجيل الدخول أو إنشاء الحساب.";
  showMessage("");
}
$("auth-email-choice").addEventListener("click", () => chooseAuthMethod("email"));
$("auth-phone-choice").addEventListener("click", () => chooseAuthMethod("phone"));
async function startSocialLogin(provider) {
  showMessage("");
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin }
    });
    if (error) throw error;
  } catch (error) {
    showMessage(error.message || "تعذّر بدء تسجيل الدخول الاجتماعي. تحقق من إعداد المزود في Supabase.", "error");
  }
}
$("auth-google-choice").addEventListener("click", () => startSocialLogin("google"));
$("auth-facebook-choice").addEventListener("click", () => startSocialLogin("facebook"));
$("auth-back").addEventListener("click", showAuthChooser);
$("email-mode-login").addEventListener("click", () => {
  authMode = "login";
  $("email-name-field").classList.add("hidden");
  $("email-submit").textContent = "تسجيل الدخول";
  $("email-forgot-password").classList.remove("hidden");
  $("email-mode-login").classList.add("active");
  $("email-mode-signup").classList.remove("active");
  showMessage("");
});
$("email-mode-signup").addEventListener("click", () => {
  authMode = "signup";
  $("email-name-field").classList.remove("hidden");
  $("email-submit").textContent = "إنشاء حساب";
  $("email-forgot-password").classList.add("hidden");
  $("email-mode-signup").classList.add("active");
  $("email-mode-login").classList.remove("active");
  showMessage("");
});

$("email-forgot-password").addEventListener("click", async () => {
  const email = $("email-address").value.trim();
  if (!email) {
    showMessage("أدخل بريدك الإلكتروني أولاً، ثم اضغط نسيت كلمة المرور.", "error");
    $("email-address").focus();
    return;
  }
  const button = $("email-forgot-password");
  button.disabled = true;
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
    showMessage("إذا كان البريد مسجلاً، فستصلك رسالة تحتوي رابط إعادة تعيين كلمة المرور.", "success");
  } catch (error) {
    showMessage(error.message || "تعذّر إرسال رابط إعادة التعيين.", "error");
  } finally {
    button.disabled = false;
  }
});

$("password-recovery-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("password-recovery-submit");
  const password = $("new-password").value;
  const confirmation = $("confirm-new-password").value;
  if (password.length < 8) {
    showMessage("يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.", "error");
    return;
  }
  if (password !== confirmation) {
    showMessage("كلمتا المرور غير متطابقتين.", "error");
    return;
  }
  button.disabled = true;
  try {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    $("password-recovery-form").reset();
    if (data.user) await showHome(data.user, "تم تحديث كلمة المرور بنجاح.");
  } catch (error) {
    showMessage(error.message || "تعذّر تحديث كلمة المرور.", "error");
  } finally {
    button.disabled = false;
  }
});
$("email-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("email-submit");
  button.disabled = true;
  showMessage("");
  try {
    const email = $("email-address").value.trim();
    const password = $("email-password").value;
    if (!email || password.length < 8) throw new Error("أدخل بريداً إلكترونياً صحيحاً وكلمة مرور من 8 أحرف على الأقل.");
    if (authMode === "signup") {
      const displayName = $("email-display-name").value.trim();
      if (!displayName) throw new Error("اكتب اسمك لإكمال إنشاء الحساب.");
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { display_name: displayName } }
      });
      if (error) throw error;
      if (data.session && data.user) await showHome(data.user);
      else showMessage("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده ثم سجّل الدخول.", "success");
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await showHome(data.user);
    }
  } catch (error) {
    showMessage(error.message || "تعذّر إكمال العملية.", "error");
  } finally { button.disabled = false; }
});
function normalizeIraqiPhone(value) {
  let digits = String(value || "").replace(/[\s()+-]/g, "");
  if (digits.startsWith("00964")) digits = digits.slice(2);
  if (digits.startsWith("07")) digits = "964" + digits.slice(1);
  else if (digits.startsWith("7")) digits = "964" + digits;
  return /^9647\d{9}$/.test(digits) ? "+" + digits : null;
}
let pendingPhoneAuthType = "sms";
let pendingPhoneAuthNumber = null;
async function requestPhoneOtp() {
  const phone = normalizeIraqiPhone($("phone").value);
  if (!phone) throw new Error("أدخل رقم هاتف عراقي صحيحاً مثل 07XXXXXXXXX.");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const activeUser = sessionData.session?.user;
  if (activeUser?.is_anonymous) {
    const { error } = await supabase.auth.updateUser({ phone });
    if (error) throw error;
    pendingPhoneAuthType = "phone_change";
  } else {
    const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } });
    if (error) throw error;
    pendingPhoneAuthType = "sms";
  }
  pendingPhoneAuthNumber = phone;
  $("phone-otp-panel").classList.remove("hidden");
  $("phone-otp").value = "";
  $("phone-otp").focus();
  showMessage("إذا كان الرقم صالحاً، فسيصلك رمز تحقق. أدخل الرمز لإكمال الدخول أو إنشاء الحساب.", "success");
}
$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("submit-auth");
  button.disabled = true;
  showMessage("");
  try { await requestPhoneOtp(); }
  catch (error) { showMessage(error.message || "تعذّر إرسال رمز التحقق.", "error"); }
  finally { button.disabled = false; }
});
$("verify-phone-otp").addEventListener("click", async () => {
  const button = $("verify-phone-otp");
  const token = $("phone-otp").value.trim();
  if (!pendingPhoneAuthNumber) { showMessage("أرسل رمز التحقق أولاً.", "error"); return; }
  if (!/^\\d{6}$/.test(token)) { showMessage("أدخل رمز التحقق المكوّن من 6 أرقام.", "error"); return; }
  button.disabled = true;
  try {
    const { data, error } = await supabase.auth.verifyOtp({ phone: pendingPhoneAuthNumber, token, type: pendingPhoneAuthType });
    if (error) throw error;
    if (!data.session || !data.user) throw new Error("لم تكتمل جلسة الدخول. أعد المحاولة.");
    $("phone-otp-panel").classList.add("hidden");
    $("auth-form").reset();
    pendingPhoneAuthNumber = null;
    await showHome(data.user, "تم توثيق رقم الهاتف وتسجيل الدخول بنجاح.");
  } catch (error) { showMessage(error.message || "رمز التحقق غير صحيح أو منتهي الصلاحية.", "error"); }
  finally { button.disabled = false; }
});
$("resend-phone-otp").addEventListener("click", async () => {
  const button = $("resend-phone-otp");
  button.disabled = true;
  try {
    if (!pendingPhoneAuthNumber) throw new Error("أدخل رقم الهاتف أولاً.");
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session?.user?.is_anonymous) {
      const { error } = await supabase.auth.updateUser({ phone: pendingPhoneAuthNumber });
      if (error) throw error;
      pendingPhoneAuthType = "phone_change";
    } else {
      const { error } = await supabase.auth.signInWithOtp({ phone: pendingPhoneAuthNumber, options: { shouldCreateUser: true } });
      if (error) throw error;
      pendingPhoneAuthType = "sms";
    }
    showMessage("أعدنا إرسال رمز التحقق إذا كان الرقم صالحاً.", "success");
  } catch (error) { showMessage(error.message || "تعذرت إعادة إرسال الرمز.", "error"); }
  finally { button.disabled = false; }
});
$("change-phone").addEventListener("click", () => {
  $("phone").value = "";
  $("phone").disabled = false;
  $("phone").focus();
  showMessage("");
});
$("upgrade-phone-auth")?.addEventListener("click", () => {
  authView.classList.remove("hidden");
  homeView.classList.add("hidden");
  showAuthChooser();
  chooseAuthMethod("phone");
  $("phone").value = normalizeIraqiPhone(currentUser?.user_metadata?.phone || "") || "";
  showMessage("سنحوّل حسابك الحالي إلى دخول برقم الهاتف بعد التحقق، مع الاحتفاظ بمعرّف الحساب ورصيدك وسجلك.", "info");
});
$("signout").addEventListener("click", async () => {
  if (!confirm("تسجيل الخروج سيُنهي الجلسة المرتبطة بهذا الجهاز. لا يمكن استعادة هذا الحساب برقم الهاتف وحده. هل تريد المتابعة؟")) return;
  const { error } = await supabase.auth.signOut();
  if (error) { showMessage(error.message, "error"); return; }
  showAuthChooser();
  showAuth();
});

// Wallet, WhatsApp verification and withdrawal are connected to existing server functions.
// The server remains authoritative for winner eligibility, verified phone and available prize balance.
let verifiedPhoneForSession = null;
function formatIQD(value) {
  return new Intl.NumberFormat("ar-IQ", { maximumFractionDigits: 0 }).format(Number(value || 0)) + " د.ع";
}
function verificationPhone() {
  return normalizeIraqiPhone($("whatsapp-phone-input").value || currentUser?.user_metadata?.phone || currentUser?.phone || "");
}
function friendlyWithdrawalError(code) {
  const messages = {
    verified_phone_required: "يجب توثيق رقم الهاتف عبر واتساب قبل طلب السحب.",
    withdrawal_only_for_competition_winners: "السحب متاح للفائزين الذين أُضيفت جائزتهم إلى رصيد الجوائز فقط.",
    withdrawal_already_pending: "لديك طلب سحب قيد المعالجة بالفعل.",
    insufficient_prize_balance: "رصيد الجوائز غير كافٍ للمبلغ المطلوب.",
    invalid_withdrawal_request: "تحقق من مبلغ السحب وطريقة الدفع وبيانات الحساب.",
    too_many_requests: "طلبات التحقق كثيرة. انتظر قليلاً ثم حاول مجدداً.",
    invalid_or_expired_code: "رمز واتساب غير صحيح أو انتهت صلاحيته.",
    phone_already_linked_to_another_account: "هذا الرقم موثق في حساب آخر.",
    profile_not_found: "لم نعثر على ملف اللاعب المرتبط بهذه الجلسة."
  };
  return messages[code] || "تعذّر إكمال الطلب حالياً. حاول لاحقاً.";
}
async function refreshWalletAndVerification(user = currentUser) {
  if (!user) return;
  $("prize-balance").textContent = "جارٍ التحميل…";
  $("verified-phone-status").textContent = "جارٍ التحقق…";
  const [{ data: wallet, error: walletError }, { data: profile, error: profileError }, { data: requests, error: requestsError }] = await Promise.all([
    supabase.from("wallets").select("prize_balance").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("verified_phone, phone_verified_at").eq("id", user.id).maybeSingle(),
    supabase.from("withdrawal_requests").select("amount, method, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5)
  ]);
  $("prize-balance").textContent = walletError ? "تعذّر تحميل الرصيد" : formatIQD(wallet?.prize_balance || 0);
  verifiedPhoneForSession = profile?.verified_phone || null;
  const verified = Boolean(profile?.verified_phone && profile?.phone_verified_at);
  $("verified-phone-status").textContent = verified ? "موثّق عبر واتساب" : "غير موثّق";
  $("verified-phone-status").classList.toggle("status-ok", verified);
  $("whatsapp-verification-panel").classList.toggle("hidden", verified);
  $("withdrawal-form").classList.toggle("hidden", !verified);
  const phone = normalizeIraqiPhone(user.user_metadata?.phone || user.phone || "");
  $("whatsapp-phone").textContent = phone || "أدخل رقمك للتوثيق";
  $("whatsapp-phone-input").value = phone || "";
  $("send-whatsapp-code").disabled = verified;
  $("withdrawal-history").replaceChildren();
  if (requestsError) {
    $("withdrawal-history").textContent = "تعذّر تحميل سجل الطلبات.";
  } else if (!requests?.length) {
    $("withdrawal-history").textContent = "لا توجد طلبات سحب سابقة.";
  } else {
    for (const request of requests) {
      const item = document.createElement("div");
      item.className = "withdrawal-history-row";
      const status = request.status === "pending" ? "قيد المراجعة" : request.status === "approved" ? "موافق عليه" : request.status === "paid" ? "تم الدفع" : request.status;
      item.textContent = formatIQD(request.amount) + " · " + status + " · " + new Date(request.created_at).toLocaleDateString("ar-IQ");
      $("withdrawal-history").appendChild(item);
    }
  }
  if (profileError) $("verified-phone-status").textContent = "تعذّر تحميل حالة التوثيق";
}
async function sendWhatsAppVerificationCode() {
  const phone = verificationPhone();
  if (!phone) throw new Error("لا يوجد رقم هاتف صالح مرتبط بهذا الحساب.");
  const { data, error } = await supabase.functions.invoke("phone-otp", { body: { action: "send", phone } });
  if (error || data?.error) throw new Error(data?.error || error?.message || "otp_send_failed");
  $("whatsapp-code-panel").classList.remove("hidden");
  $("whatsapp-code").focus();
}
$("send-whatsapp-code").addEventListener("click", async () => {
  const button = $("send-whatsapp-code");
  button.disabled = true;
  try {
    await sendWhatsAppVerificationCode();
    $("whatsapp-message").textContent = "أرسلنا رمز التحقق عبر واتساب إلى " + $("whatsapp-phone").textContent;
    $("whatsapp-message").className = "message success";
  } catch (error) {
    $("whatsapp-message").textContent = friendlyWithdrawalError(error.message);
    $("whatsapp-message").className = "message error";
  } finally {
    button.disabled = Boolean(verifiedPhoneForSession);
  }
});
$("verify-whatsapp-code").addEventListener("click", async () => {
  const button = $("verify-whatsapp-code");
  const code = $("whatsapp-code").value.trim();
  const phone = verificationPhone();
  if (!/^[0-9]{6}$/.test(code)) {
    $("whatsapp-message").textContent = "أدخل رمز واتساب المكوّن من 6 أرقام.";
    $("whatsapp-message").className = "message error";
    return;
  }
  button.disabled = true;
  try {
    const { data, error } = await supabase.functions.invoke("phone-otp", { body: { action: "verify", phone, code } });
    if (error || data?.error || data?.verified !== true) throw new Error(data?.error || error?.message || "invalid_or_expired_code");
    $("whatsapp-message").textContent = "تم توثيق رقمك بنجاح. أصبح بإمكانك تقديم طلب سحب إذا كنت مستوفياً لشروط الفوز والرصيد.";
    $("whatsapp-message").className = "message success";
    $("whatsapp-code-panel").classList.add("hidden");
    $("whatsapp-code").value = "";
    await refreshWalletAndVerification();
  } catch (error) {
    $("whatsapp-message").textContent = friendlyWithdrawalError(error.message);
    $("whatsapp-message").className = "message error";
  } finally {
    button.disabled = false;
  }
});
$("withdrawal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("submit-withdrawal");
  const amount = Number($("withdrawal-amount").value);
  const method = $("withdrawal-method").value;
  const accountDetails = $("withdrawal-account-details").value.trim();
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    $("withdrawal-message").textContent = "أدخل مبلغاً صحيحاً أكبر من صفر.";
    $("withdrawal-message").className = "message error";
    return;
  }
  if (!method || accountDetails.length < 2) {
    $("withdrawal-message").textContent = "أكمل طريقة الدفع وبيانات الحساب.";
    $("withdrawal-message").className = "message error";
    return;
  }
  if (!verifiedPhoneForSession) {
    $("withdrawal-message").textContent = "وثّق رقمك عبر واتساب أولاً.";
    $("withdrawal-message").className = "message error";
    return;
  }
  if (!confirm("تأكيد طلب سحب بقيمة " + formatIQD(amount) + "؟ سيحجز الخادم المبلغ من رصيد الجوائز إذا استوفيت الشروط.")) return;
  button.disabled = true;
  try {
    const { data, error } = await supabase.functions.invoke("request-withdrawal", {
      body: { amount, method, account_details: accountDetails, request_key: crypto.randomUUID() }
    });
    if (error || data?.error || data?.ok !== true) throw new Error(data?.error || error?.message || "withdrawal_request_failed");
    $("withdrawal-message").textContent = "تم تسجيل طلب السحب رقم " + data.withdrawal_id + " وهو قيد المراجعة.";
    $("withdrawal-message").className = "message success";
    $("withdrawal-form").reset();
    await refreshWalletAndVerification();
  } catch (error) {
    $("withdrawal-message").textContent = friendlyWithdrawalError(error.message);
    $("withdrawal-message").className = "message error";
  } finally {
    button.disabled = false;
  }
});

// Challenge flow: all scoring and answer validation remain server-side.
let activeAttemptId = null;
let activeQuestion = null;
let activeChallengeType = "thursday";
let questionTimer = null;
let answerInFlight = false;
let pendingAnswerSubmission = null;

function stopQuestionTimer() {
  if (questionTimer) clearInterval(questionTimer);
  questionTimer = null;
}

function gameMessage(text, kind = "") {
  const node = $("game-message");
  node.textContent = text;
  node.className = ("message " + kind).trim();
}

async function invokeGameFunction(name, body) {
  const result = await supabase.functions.invoke(name, { body });
  if (result.error) {
    let detail = "";
    try {
      if (result.error.context && typeof result.error.context.json === "function") {
        const payload = await result.error.context.json();
        detail = payload.error || payload.message || "";
      }
    } catch (_) {}
    throw new Error(detail || result.error.message || "تعذّر الاتصال بالخادم.");
  }
  if (result.data && result.data.error) throw new Error(result.data.error);
  return result.data || {};
}

function friendlyGameError(error) {
  const code = String(error && error.message || "");
  const messages = {
    competition_not_ready: "المسابقة لم تُفعّل بعد. حاول لاحقاً.",
    daily_attempt_already_used: "استخدمت التحدي اليومي لهذا اليوم. عُد غداً.",
    competition_closed: "التحدي مغلق حالياً. تحقق من موعد فتح التحدي.",
    attempt_not_active: "انتهت هذه المحاولة. ابدأ محاولة جديدة.",
    question_bank_incomplete: "بنك أسئلة المسابقة يحتاج إلى استكمال.",
    unauthorized: "انتهت جلسة الدخول. سجّل الدخول مجدداً."
  };
  return messages[code] || "تعذّر إكمال العملية. حاول مرة أخرى.";
}

async function startChallenge(challengeType) {
  const button = $(challengeType === "daily" ? "start-daily" : "start-thursday");
  button.disabled = true;
  $("game-title").textContent = challengeType === "daily" ? "التحديات اليومية" : "تحدّي الخميس";
  $("game-view").classList.remove("hidden");
  $("question-area").classList.add("hidden");
  gameMessage("جارٍ الاتصال بالمسابقة…");
  try {
    activeChallengeType = challengeType;
    const data = await invokeGameFunction("start-challenge", { challenge_type: challengeType });
    if (!data.attempt_id) throw new Error("تعذّر إنشاء محاولة المسابقة.");
    activeAttemptId = data.attempt_id;
    await loadNextChallengeQuestion();
  } catch (error) {
    gameMessage(friendlyGameError(error), "error");
  } finally {
    button.disabled = false;
  }
}

async function loadNextChallengeQuestion() {
  stopQuestionTimer();
  answerInFlight = false;
  pendingAnswerSubmission = null;
  $("retry-answer").classList.add("hidden");
  $("question-area").classList.add("hidden");
  try {
    const data = await invokeGameFunction("get-next-question", { attempt_id: activeAttemptId });
    if (data.complete) {
      gameMessage("انتهت الأسئلة المتاحة في هذه المحاولة.", "success");
      activeAttemptId = null;
      return;
    }
    if (data.message === "question_bank_incomplete") {
      gameMessage("بنك أسئلة المسابقة يحتاج إلى استكمال.", "error");
      return;
    }
    if (!data.question_id || !data.delivery_id || !data.expires_at) {
      gameMessage("لم يتم إرجاع سؤال صالح. أوقفنا المحاولة حفاظاً على نتيجتك.", "error");
      return;
    }
    activeQuestion = data;
    $("question-text").textContent = data.question_text || "السؤال";
    $("question-category").textContent = data.category || "سؤال";
    $("question-area").classList.remove("hidden");
    $("answer-options").replaceChildren();
    [["A", data.option_a], ["B", data.option_b], ["C", data.option_c], ["D", data.option_d]].forEach(([letter, value]) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "answer-option";
      option.textContent = letter + " — " + (value || "");
      option.addEventListener("click", () => submitChallengeAnswer(letter));
      $("answer-options").appendChild(option);
    });
    startQuestionCountdown(data.expires_at);
    gameMessage("اختر إجابتك قبل انتهاء الوقت.");
  } catch (error) {
    gameMessage(friendlyGameError(error), "error");
  }
}

function startQuestionCountdown(expiresAt) {
  const expiry = Date.parse(expiresAt);
  const update = () => {
    const remaining = Math.max(0, Math.ceil((expiry - Date.now()) / 1000));
    $("question-timer").textContent = remaining + " ثانية";
    if (remaining <= 0) {
      stopQuestionTimer();
      submitChallengeAnswer(null);
    }
  };
  update();
  questionTimer = setInterval(update, 250);
}

async function submitChallengeAnswer(answer, requestId = crypto.randomUUID()) {
  if (!activeQuestion || answerInFlight) return;
  answerInFlight = true;
  pendingAnswerSubmission = { answer, requestId };
  $("retry-answer").classList.add("hidden");
  stopQuestionTimer();
  Array.from($("answer-options").querySelectorAll("button")).forEach(button => { button.disabled = true; });
  try {
    const result = await invokeGameFunction("submit-answer", {
      attempt_id: activeAttemptId,
      question_id: activeQuestion.question_id,
      delivery_id: activeQuestion.delivery_id,
      answer: answer,
      request_id: requestId,
      section_key: activeQuestion.section_key || activeChallengeType
    });
    activeQuestion = null;
    pendingAnswerSubmission = null;
    $("retry-answer").classList.add("hidden");
    $("question-area").classList.add("hidden");
    // An idempotent retry returns the original event without a fresh attempt status.
    // Resume by asking the server for the next question; this never resubmits the answer.
    if (result.duplicate) {
      gameMessage("تم استلام إجابتك سابقاً. نتحقق من حالة المحاولة…");
      await loadNextChallengeQuestion();
      return;
    }
    if (result.status === "reset") {
      gameMessage("انتهت المحاولة بعد بلوغ حد الإجابات الخاطئة. لم يتم خصم أي رصيد مالي.", "error");
      activeAttemptId = null;
      return;
    }
    if (result.status === "completed") {
      gameMessage("أكملت التحدي. تم حفظ نتيجتك على الخادم.", "success");
      activeAttemptId = null;
      return;
    }
    if (result.is_timeout) gameMessage("انتهى الوقت واحتُسب السؤال إجابة خاطئة.", "error");
    else if (result.is_correct) gameMessage("إجابة صحيحة ✓", "success");
    else gameMessage("إجابة غير صحيحة.", "error");
    setTimeout(() => {
      if (activeAttemptId !== null) loadNextChallengeQuestion();
    }, 650);
  } catch (error) {
    answerInFlight = false;
    if (answer === null && String(error && error.message || "").includes("answer_required_before_expiry")) {
      gameMessage("لحظة… نتحقق من انتهاء الوقت على الخادم.");
      setTimeout(() => submitChallengeAnswer(null, requestId), 350);
      return;
    }
    gameMessage(friendlyGameError(error) + " اضغط إعادة المحاولة لإرسال نفس الطلب بأمان.", "error");
    $("retry-answer").classList.remove("hidden");
  }
}

$("retry-answer").addEventListener("click", () => {
  if (!pendingAnswerSubmission || answerInFlight) return;
  submitChallengeAnswer(pendingAnswerSubmission.answer, pendingAnswerSubmission.requestId);
});

$("start-thursday").addEventListener("click", () => startChallenge("thursday"));
$("start-daily").addEventListener("click", () => startChallenge("daily"));

supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    showPasswordRecovery();
    return;
  }
  // Defer Supabase calls until after the auth callback has returned.
  queueMicrotask(() => {
    if (session?.user) {
      showHome(session.user);
    } else if (currentUser) {
      showAuthChooser();
      showAuth();
    }
  });
});

const { data: sessionData } = await supabase.auth.getSession();
if (sessionData.session?.user) {
  await showHome(sessionData.session.user);
} else {
  showAuthChooser();
  showAuth();
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW registration failed:", err));
  });
}
