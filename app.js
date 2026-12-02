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
let otpSent = false;
let pendingPhone = null;

$("year").textContent = new Date().getFullYear();

function showMessage(text, kind = "") {
  message.textContent = text;
  message.className = `message ${kind}`.trim();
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
  $("player-phone").textContent = user.phone || "";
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


function normalizeIraqiPhone(value) {
  let digits = String(value || "").replace(/[\s()+-]/g, "");
  if (digits.startsWith("00964")) digits = digits.slice(2);
  if (digits.startsWith("07")) digits = "964" + digits.slice(1);
  else if (digits.startsWith("7")) digits = "964" + digits;
  return /^9647\d{9}$/.test(digits) ? "+" + digits : null;
}
function resetOtpForm() {
  otpSent = false; pendingPhone = null;
  $("phone-field").classList.remove("hidden");
  $("otp-field").classList.add("hidden");
  $("phone").disabled = false; $("phone").value = ""; $("otp").value = "";
  $("submit-auth").textContent = "إرسال رمز واتساب";
  $("resend-otp").classList.add("hidden");
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("submit-auth"); button.disabled = true; showMessage("");
  try {
    if (!otpSent) {
      const phone = normalizeIraqiPhone($("phone").value);
      if (!phone) throw new Error("أدخل رقم هاتف عراقي صحيحاً مثل 07XXXXXXXXX.");
      const { error } = await supabase.auth.signInWithOtp({ phone, options: { channel: "sms", shouldCreateUser: true } });
      if (error) throw error;
      pendingPhone = phone; otpSent = true;
      $("phone").value = phone; $("phone").disabled = true;
      $("phone-field").classList.add("hidden"); $("otp-field").classList.remove("hidden");
      $("resend-otp").classList.remove("hidden");
      button.textContent = "تأكيد الرمز والدخول"; $("otp").focus();
      showMessage("أرسلنا رمز التحقق عبر WhatsApp. أدخله لإكمال الدخول.", "success");
    } else {
      const token = $("otp").value.trim();
      if (!/^\d{6}$/.test(token)) throw new Error("أدخل رمز التحقق المكوّن من 6 أرقام.");
      const { data, error } = await supabase.auth.verifyOtp({ phone: pendingPhone, token, type: "sms" });
      if (error) throw error;
      if (!data.session || !data.user) throw new Error("لم تُنشأ جلسة دخول. أعد المحاولة.");
      await showHome(data.user);
    }
  } catch (error) {
    console.error("Phone authentication error:", error);
    showMessage(error.message || "تعذّر إكمال الدخول. حاول مرة أخرى.", "error");
  } finally { button.disabled = false; }
});
$("resend-otp").addEventListener("click", async () => {
  if (!pendingPhone) return;
  const button = $("resend-otp"); button.disabled = true;
  try {
    const { error } = await supabase.auth.signInWithOtp({ phone: pendingPhone, options: { channel: "sms", shouldCreateUser: true } });
    if (error) throw error;
    showMessage("تم طلب رمز جديد عبر WhatsApp.", "success");
  } catch (error) { showMessage(error.message || "تعذّر إعادة إرسال الرمز.", "error"); }
  finally { button.disabled = false; }
});
$("change-phone").addEventListener("click", resetOtpForm);

$("signout").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    showMessage(error.message, "error");
    return;
  }
  resetOtpForm();
  showAuth();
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
  resetOtpForm();
  showAuth();
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW registration failed:", err));
  });
}
