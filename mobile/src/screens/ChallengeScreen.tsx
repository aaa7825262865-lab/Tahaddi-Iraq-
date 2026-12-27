import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View, SafeAreaView, StatusBar } from 'react-native';
import { supabase } from '../lib/supabase';
import { AdEventType, BannerAd, BannerAdSize, InterstitialAd, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';
import { addRewardPoints, getRewardPoints, spendRewardPoints } from '../lib/rewardPoints';
import { initializeAds } from '../lib/admob';

type ChallengeType = 'daily' | 'thursday';
type Question = {
  delivery_id: string;
  question_id: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  category?: string | null;
  section_key?: string | null;
  timer_seconds: number;
  correct_answer?: 'A' | 'B' | 'C' | 'D';
  issued_at?: string;
  expires_at?: string;
};
type AnswerResult = {
  ok: boolean;
  is_correct: boolean;
  correct_answer?: 'A' | 'B' | 'C' | 'D' | null;
  status?: string;
  total_answers?: number;
  incorrect_count?: number;
  duplicate?: boolean;
  round_lost?: boolean;
  round_failed?: boolean;
  round_completed?: boolean;
  round_number?: number;
  round_earned_amount?: number;
  question_balance?: number;
  thursday_question_balance?: number;
};
const optionLabels = ['A', 'B', 'C', 'D'] as const;
const useTestAds = __DEV__ || process.env.EXPO_PUBLIC_ADMOB_TEST_ADS === 'true';
const bannerUnitId = useTestAds ? TestIds.BANNER : 'ca-app-pub-4638140789015333/2372958298';
const interstitialUnitId = useTestAds ? TestIds.INTERSTITIAL : 'ca-app-pub-4638140789015333/1007392384';
const rewardedUnitId = useTestAds ? TestIds.REWARDED : 'ca-app-pub-4638140789015333/5965039749';

export default function ChallengeScreen({ challengeType, onBack, userId }: { challengeType: ChallengeType; onBack: () => void; userId: string }) {
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [submittedAnswer, setSubmittedAnswer] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [correctAnswer, setCorrectAnswer] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [finished, setFinished] = useState(false);
  const [totalAnswers, setTotalAnswers] = useState(0);
  const [correctAnswers, setCorrectAnswers] = useState(0);
  const [wrongAnswers, setWrongAnswers] = useState(0);
  const [questionBalance, setQuestionBalance] = useState<number | null>(null);
  const [thursdayBalance, setThursdayBalance] = useState<number | null>(null);
  const [rewardPoints, setRewardPoints] = useState(0);
  const [rewardReady, setRewardReady] = useState(false);
  const [rewardLoaded, setRewardLoaded] = useState(false);
  const [hiddenChoices, setHiddenChoices] = useState<Array<'A'|'B'|'C'|'D'>>([]);
  const [adStatus, setAdStatus] = useState('جارٍ تجهيز إعلان المكافأة...');
  const [adsInitialized, setAdsInitialized] = useState(false);
  const [bannerRetryKey, setBannerRetryKey] = useState(0);
  const bannerRetryCount = useRef(0);
  const bannerRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interstitialRetryCount = useRef(0);
  const rewardedEarned = useRef(false);
  const rewardedRetryCount = useRef(0);
  const rewardedRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rewarded = useRef(RewardedAd.createForAdRequest(rewardedUnitId, { requestNonPersonalizedAdsOnly: true })).current;
  const timeoutSent = useRef(false);
  const pendingRequest = useRef<{ deliveryId: string; requestId: string } | null>(null);
  const title = challengeType === 'thursday' ? 'تحدّي الخميس' : 'التحديات اليومية';
  const attemptIdRef = useRef<number | null>(null);
  const waitingForAd = useRef(false);
  const completedSinceInterstitial = useRef(0);
  const interstitialLoaded = useRef(false);
  const pendingNextAttemptId = useRef<number | null>(null);
  const interstitial = useRef(InterstitialAd.createForAdRequest(interstitialUnitId, { requestNonPersonalizedAdsOnly: true })).current;

  useEffect(() => { setRewardPoints(getRewardPoints(userId)); }, [userId]);

  // Wait for the native Google Mobile Ads SDK before mounting ad views or loading ad units.
  useEffect(() => {
    let active = true;
    void initializeAds().then(() => {
      if (active) setAdsInitialized(true);
    }).catch((error) => {
      console.warn('[AdMob] SDK initialization failed on challenge screen:', error);
      if (active) setAdStatus('تعذّرت تهيئة الإعلانات حالياً. يمكنك متابعة المسابقة دون إعلانات.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const scheduleRewardedRetry = () => {
      if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current);
      const delays = [30000, 60000, 120000];
      const delay = delays[Math.min(rewardedRetryCount.current, delays.length - 1)];
      rewardedRetryCount.current += 1;
      setAdStatus('الإعلان غير متاح حالياً. سنعيد المحاولة تلقائياً، ويمكنك متابعة التحدي.');
      rewardedRetryTimer.current = setTimeout(() => {
        rewardedRetryTimer.current = null;
        if (adsInitialized) rewarded.load();
      }, delay);
    };
    const loaded = rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
      setRewardLoaded(true);
      rewardedRetryCount.current = 0;
      if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current);
      rewardedRetryTimer.current = null;
      setAdStatus('إعلان المكافأة جاهز للمشاهدة.');
    });
    const earned = rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      if (rewardedEarned.current) return;
      rewardedEarned.current = true;
      setRewardPoints(addRewardPoints(userId, 10));
      setRewardReady(false);
      setMessage('اكتملت مشاهدة الإعلان: أُضيفت 10 نقاط مساعدة.');
    });
    const closed = rewarded.addAdEventListener(AdEventType.CLOSED, () => {
      setRewardLoaded(false);
      rewardedEarned.current = false;
      if (adsInitialized) rewarded.load();
    });
    const failed = rewarded.addAdEventListener(AdEventType.ERROR, (error) => {
      setRewardLoaded(false);
      console.warn('[AdMob] Rewarded ad failed to load/show:', error);
      scheduleRewardedRetry();
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && adsInitialized && !rewardedRetryTimer.current && !rewardLoaded) {
        rewardedRetryTimer.current = setTimeout(() => {
          rewardedRetryTimer.current = null;
          if (adsInitialized) rewarded.load();
        }, 1200);
      }
    });
    if (adsInitialized) rewarded.load();
    return () => {
      if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current);
      appStateSubscription.remove();
      loaded(); earned(); closed(); failed();
    };
  }, [rewarded, userId, adsInitialized]);

  async function showRewardAd() {
    if (!rewardReady || !rewardLoaded || busy) return;
    rewardedEarned.current = false;
    try { await rewarded.show(); }
    catch { setRewardLoaded(false); setAdStatus('تعذّر فتح الإعلان. حاول لاحقاً.'); if (adsInitialized) rewarded.load(); }
  }

  async function useFiftyFifty() {
    if (!question || !attemptId || rewardPoints < 10 || busy || feedback) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('challenge_fifty_fifty', { p_attempt_id: attemptId, p_delivery_id: question.delivery_id });
      if (error) throw error;
      const wrong = Array.isArray(data?.wrong_choices) ? data.wrong_choices as Array<'A'|'B'|'C'|'D'> : [];
      if (wrong.length !== 2) throw new Error('لم يتم تجهيز الاختيارين.');
      const remaining = spendRewardPoints(userId, 10);
      if (remaining === null) throw new Error('لا توجد نقاط كافية. تحتاج إلى 10 نقاط.');
      setHiddenChoices(wrong);
      setRewardPoints(remaining);
      setMessage('تم حذف اختيارين خاطئين.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذّر استخدام المساعدة.'); }
    finally { setBusy(false); }
  }

  async function functionErrorMessage(error: any, data: any): Promise<string> {
    if (typeof data?.error === 'string') return data.error;
    try {
      const response = error?.context;
      if (response && typeof response.clone === 'function') {
        const body = await response.clone().json();
        if (typeof body?.error === 'string') return body.error;
      }
    } catch {}
    return error instanceof Error ? error.message : 'تعذّر إكمال العملية.';
  }

  function handleInactiveAttempt() {
    setQuestion(null);
    attemptIdRef.current = null;
    waitingForAd.current = false;
    setAttemptId(null);
    setFeedback(null);
    setFinished(true);
    setMessage('انتهت هذه المحاولة أو أُعيد ضبطها على الخادم. لم تُحتسب إجابة إضافية. يمكنك بدء محاولة جديدة.');
  }

  async function loadNextQuestion(id: number) {
    setBusy(true);
    setMessage('');
    setFeedback(null);
    setSubmittedAnswer(null);
    setCorrectAnswer(null);
    setHiddenChoices([]);
    setQuestion(null);
    try {
      const { data, error } = await supabase.functions.invoke('get-next-question', { body: { attempt_id: id } });
      if (error) throw error;
      if (data?.complete) {
        setFinished(true);
        setQuestion(null);
        setMessage('أكملت بنك الأسئلة المتاح لهذه المسابقة.');
        return;
      }
      if (!data?.delivery_id || !data?.question_id) {
        setQuestion(null);
        setMessage(data?.message === 'question_bank_incomplete'
          ? 'الأسئلة المخصصة لهذه المرحلة تحتاج إلى استكمال. لم نخترع أسئلة بديلة.'
          : 'لم يصل سؤال صالح من الخادم.');
        return;
      }
      const next: Question = data;
      timeoutSent.current = false;
      pendingRequest.current = null;
      setQuestion(next);
      setSecondsLeft(15);
    } catch (e) {
      const msg = await functionErrorMessage(e, null);
      if (msg.includes('attempt_not_active') || msg.includes('attempt_not_found')) handleInactiveAttempt();
      else setMessage(msg || 'تعذّر تحميل السؤال.');
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    setMessage('');
    setFinished(false);
    setQuestion(null);
    setFeedback(null);
    setSubmittedAnswer(null);
    setCorrectAnswer(null);
    setTotalAnswers(0);
    setCorrectAnswers(0);
    setWrongAnswers(0);
    completedSinceInterstitial.current = 0;
    try {
      const { data, error } = await supabase.functions.invoke('start-challenge', { body: { challenge_type: challengeType } });
      if (error) throw error;
      if (!data?.attempt_id) throw new Error(data?.error || 'تعذّر بدء المسابقة.');
      const id = Number(data.attempt_id);
      attemptIdRef.current = id;
      setAttemptId(id);
      await loadNextQuestion(id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'تعذّر بدء المسابقة.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer(answer: 'A' | 'B' | 'C' | 'D' | null) {
    if (!attemptId || !question || busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (!pendingRequest.current || pendingRequest.current.deliveryId !== question.delivery_id) {
        pendingRequest.current = { deliveryId: question.delivery_id, requestId: `ans-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}` };
      }
      const requestId = pendingRequest.current.requestId;
      let data: any = null;
      let error: any = null;
      // Retry the exact same request after transient network failures. The stable request_id
      // makes retries idempotent, so an answer can never be counted twice.
      for (let retry = 0; retry < 20; retry++) {
        const response = await supabase.functions.invoke('submit-answer', {
        body: {
          attempt_id: attemptId,
          question_id: question.question_id,
          delivery_id: question.delivery_id,
          answer,
          request_id: requestId,
          section_key: question.section_key ?? null,
        },
        });
        data = response.data;
        error = response.error;
        if (!error) break;
        const status = Number(error?.context?.status ?? error?.status ?? 0);
        const retryable = status === 0 || status >= 500 || /fetch|network|timeout|connection/i.test(String(error?.message ?? ''));
        if (!retryable || retry === 19) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      if (error) {
        const msg = await functionErrorMessage(error, data);
        if (msg.includes('attempt_not_active') || msg.includes('attempt_not_found')) {
          handleInactiveAttempt();
          return;
        }
        throw new Error(msg);
      }
      pendingRequest.current = null;
      const result = data as AnswerResult;
      if (!result?.ok) throw new Error(data?.error || 'لم يتم تسجيل الإجابة.');
      const isCorrect = Boolean(result.is_correct);
      setSubmittedAnswer(answer);
      setCorrectAnswer(result.correct_answer ?? null);
      setFeedback(isCorrect ? 'correct' : 'wrong');
      if (typeof result.question_balance === 'number') setQuestionBalance(result.question_balance);
      if (typeof result.thursday_question_balance === 'number') setThursdayBalance(result.thursday_question_balance);
      if (result.status === 'reset') {
        setTotalAnswers(0);
        setCorrectAnswers(0);
        setWrongAnswers(0);
        setFinished(true);
        setMessage('وصلت إلى 8 إجابات خاطئة. صُفّر رصيد تحدّي الخميس وإجابات هذه المحاولة، وبقي رصيد التحديات اليومية محفوظاً.');
      } else {
        if ((totalAnswers + 1) % 10 === 0) setRewardReady(true);
        setTotalAnswers((v) => v + 1);
        if (isCorrect) setCorrectAnswers((v) => v + 1);
        else setWrongAnswers((v) => v + 1);
        if (result.status === 'completed') {
          setFinished(true);
          setMessage(result.round_lost
            ? `خسرت الجولة رقم ${result.round_number ?? ''}. انتهت جولات اليوم، وأرباح الجولات السابقة المكتملة محفوظة.`
            : 'أكملت جميع جولات التحديات اليومية.');
        } else if (result.round_completed && result.round_failed) {
          setMessage(`انتهت الجولة رقم ${result.round_number ?? ''}. رصيد هذه الجولة صفر بسبب وجود إجابة خاطئة، وأرباح الجولات السابقة محفوظة.`);
        } else if (result.round_completed) {
          setMessage(`أكملت الجولة رقم ${result.round_number ?? ''} دون أخطاء. أُضيف ${result.round_earned_amount ?? 0} دينار إلى رصيد الاحتساب.`);
        } else if (result.round_lost) {
          setMessage('إجابة خاطئة: صُفّر رصيد هذه الجولة فقط. أكمل بقية أسئلتها، ولن تنتهي المسابقة قبل 200 إجابة فعلية.');
        } else if (answer === null) {
          setMessage('انتهى الوقت واحتُسب السؤال إجابة خاطئة.');
        } else {
          setMessage(isCorrect
            ? (challengeType === 'daily'
              ? 'إجابة صحيحة، أحسنت! تُضاف 200 دينار إلى رصيد الاحتساب عند إكمال الجولة.'
              : 'إجابة صحيحة، أُضيف 200 دينار إلى رصيد احتساب الخميس.')
            : 'إجابة خاطئة.');
        }
      }
      if (result.status !== 'completed' && result.status !== 'reset') {
        completedSinceInterstitial.current += 1;
        setTimeout(() => {
          if (attemptIdRef.current !== attemptId) return;
          if (completedSinceInterstitial.current % 4 === 0 && interstitialLoaded.current) {
            waitingForAd.current = true;
            pendingNextAttemptId.current = attemptId;
            void interstitial.show().catch(() => {
              waitingForAd.current = false;
              pendingNextAttemptId.current = null;
              void loadNextQuestion(attemptId);
            });
          } else {
            void loadNextQuestion(attemptId);
          }
        }, 1600);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'تعذّر إرسال الإجابة.';
      if (msg.includes('attempt_not_active') || msg.includes('attempt_not_found')) handleInactiveAttempt();
      else setMessage(msg);
      if (answer === null) timeoutSent.current = false;
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && adsInitialized && !interstitialLoaded.current) {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          if (adsInitialized) interstitial.load();
        }, 1200);
      }
    });
    const loaded = interstitial.addAdEventListener(AdEventType.LOADED, () => {
      interstitialLoaded.current = true;
      interstitialRetryCount.current = 0;
      console.info('[AdMob] Interstitial loaded.');
    });
    const closed = interstitial.addAdEventListener(AdEventType.CLOSED, () => {
      interstitialLoaded.current = false;
      const nextId = pendingNextAttemptId.current;
      pendingNextAttemptId.current = null;
      waitingForAd.current = false;
      if (adsInitialized) interstitial.load();
      if (nextId !== null && attemptIdRef.current === nextId) void loadNextQuestion(nextId);
    });
    const failed = interstitial.addAdEventListener(AdEventType.ERROR, (error) => {
      interstitialLoaded.current = false;
      console.warn('[AdMob] Interstitial failed to load/show:', error);
      const nextId = pendingNextAttemptId.current;
      pendingNextAttemptId.current = null;
      waitingForAd.current = false;
      if (nextId !== null && attemptIdRef.current === nextId) void loadNextQuestion(nextId);
      if (retryTimer) clearTimeout(retryTimer);
      const delays = [30000, 60000, 120000];
      const delay = delays[Math.min(interstitialRetryCount.current, delays.length - 1)];
      interstitialRetryCount.current += 1;
      retryTimer = setTimeout(() => {
        if (adsInitialized) interstitial.load();
      }, delay);
    });
    if (adsInitialized) interstitial.load();
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      appStateSubscription.remove();
      loaded(); closed(); failed();
    };
  }, [adsInitialized]);

  useEffect(() => {
    if (!attemptId || finished) return;
    let active = true;
    const beat = async () => {
      if (!active) return;
      await supabase.functions.invoke('challenge-heartbeat', { body: { attempt_id: attemptId } });
    };
    void beat();
    const interval = setInterval(() => { void beat(); }, 20000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void beat();
    });
    return () => { active = false; clearInterval(interval); subscription.remove(); };
  }, [attemptId, finished]);

  useEffect(() => {
    if (!question || busy || feedback || finished) return;
    const timer = setInterval(() => setSecondsLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(timer);
  }, [question, busy, feedback, finished]);

  useEffect(() => {
    if (!question || secondsLeft > 0 || busy || feedback || finished || timeoutSent.current) return;
    timeoutSent.current = true;
    const timer = setTimeout(() => { void submitAnswer(null); }, 700);
    return () => clearTimeout(timer);
  }, [secondsLeft, question, busy, feedback, finished]);

  return (
    <SafeAreaView style={styles.safeArea}>
    <View style={styles.root}>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹  العودة</Text></Pressable>
      <Text style={styles.kicker}>تحدّي العراق</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.balanceNote}>كل إجابة صحيحة = 200 دينار رصيد احتساب داخلي غير قابل للسحب. في اليومية تُحتسب أرباح الجولة بعد إكمال 25 سؤالاً دون خطأ.</Text>
      {questionBalance !== null && challengeType === 'daily' && <Text style={styles.balanceValue}>رصيد احتساب اليومية: {questionBalance.toLocaleString('en-US')} د.ع</Text>}
      {thursdayBalance !== null && challengeType === 'thursday' && <Text style={styles.balanceValue}>رصيد احتساب الخميس: {thursdayBalance.toLocaleString('en-US')} د.ع</Text>}
      <View style={styles.stats}>
        <View style={styles.stat}><Text style={styles.statLabel}>الإجابات</Text><Text style={styles.statValue}>{totalAnswers}</Text></View>
        <View style={styles.stat}><Text style={styles.statLabel}>الصحيحة</Text><Text style={styles.statValue}>{correctAnswers}</Text></View>
        <View style={styles.stat}><Text style={styles.statLabel}>الخاطئة</Text><Text style={styles.statValue}>{wrongAnswers}</Text></View>
      </View>
      {!attemptId || finished ? (
        <View style={styles.card}>
          <Text style={styles.info}>{message || (challengeType === 'thursday' ? 'المسابقة متاحة يوم الخميس من 6 إلى 10 مساءً بتوقيت العراق. لكل سؤال 15 ثانية.' : 'ابدأ التحدي اليومي وأجب عن الأسئلة بمدة 15 ثانية لكل سؤال.')}</Text>
          <Pressable disabled={busy} onPress={start} style={styles.primary}>
            {busy ? <ActivityIndicator color="#172235" /> : <Text style={styles.primaryText}>{attemptId ? 'بدء محاولة جديدة' : 'ابدأ المسابقة'}</Text>}
          </Pressable>
        </View>
      ) : question ? (
        <View style={styles.card}>
          <View style={styles.questionHead}>
            <Text style={styles.category}>{question.category || question.section_key || title}</Text>
            <Text style={styles.timer}>{secondsLeft} ثانية</Text>
          </View>
          <Text style={styles.question}>{question.question_text}</Text>
          <View style={styles.rewardPanel}><Text style={styles.rewardPoints}>نقاط المساعدة: {rewardPoints}</Text>{rewardReady && <><Text style={styles.message}>يمكنك مشاهدة إعلان اختياري بعد 10 إجابات للحصول على 10 نقاط.</Text><Text style={styles.message}>{adStatus}</Text><Pressable disabled={!rewardLoaded || busy} onPress={showRewardAd} style={[styles.helpButton, (!rewardLoaded || busy) && styles.disabled]}><Text style={styles.helpButtonText}>مشاهدة إعلان المكافأة (+10)</Text></Pressable></>}</View>
          {optionLabels.filter((key) => {
            const value = question[`option_${key.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d'];
            return typeof value === 'string' && value.trim().length > 0 && !hiddenChoices.includes(key);
          }).map((key) => {
            const label = question[`option_${key.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d'];
            const isCorrectChoice = correctAnswer === key;
            const isSelectedWrong = submittedAnswer === key && feedback === 'wrong';
            return (
              <Pressable key={key} disabled={busy || !!feedback} onPress={() => void submitAnswer(key)} style={[styles.option, feedback && isCorrectChoice ? styles.optionCorrect : null, isSelectedWrong ? styles.optionWrong : null]}>
                <Text style={styles.optionLetter}>{key}</Text>
                <Text style={styles.optionText}>{label}</Text>
              </Pressable>
            );
          })}
          <Pressable disabled={busy || !!feedback || rewardPoints < 10} onPress={() => void useFiftyFifty()} style={[styles.helpButton, (busy || !!feedback || rewardPoints < 10) && styles.disabled]}><Text style={styles.helpButtonText}>حذف اختيارين خاطئين (10 نقاط)</Text></Pressable>
          {!!feedback && (
            <View style={styles.feedback}>
              <Text style={[styles.feedbackText, feedback === 'correct' ? styles.correctFeedback : styles.wrongFeedback]}>{message}</Text>
              {feedback === 'wrong' && correctAnswer && <Text style={styles.correctAnswerText}>الإجابة الصحيحة: {correctAnswer} — {question[`option_${correctAnswer.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d']}</Text>}
              <Text style={styles.message}>ينتقل التطبيق تلقائياً إلى السؤال التالي…</Text>
            </View>
          )}
          {busy && !feedback && <ActivityIndicator color="#e7b65a" style={{ marginTop: 14 }} />}
          {!!message && !feedback && <Text style={styles.message}>{message}</Text>}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.info}>{message || 'جارٍ تجهيز المسابقة…'}</Text>
          <Pressable onPress={() => attemptId && void loadNextQuestion(attemptId)} style={styles.primary}><Text style={styles.primaryText}>إعادة المحاولة</Text></Pressable>
        </View>
      )}
      <Text style={styles.footnote}>تُسجّل الإجابات وتُتحقق منها على الخادم، ولا تُحتسب النتيجة اعتماداً على الهاتف وحده.</Text>
    </ScrollView>
    {adsInitialized && (
      <View style={styles.adContainer}>
        <BannerAd
          key={bannerRetryKey}
          unitId={bannerUnitId}
          size={BannerAdSize.BANNER}
          requestOptions={{ requestNonPersonalizedAdsOnly: true }}
          onAdLoaded={() => { bannerRetryCount.current = 0; if (bannerRetryTimer.current) clearTimeout(bannerRetryTimer.current); bannerRetryTimer.current = null; console.info('[AdMob] Banner loaded.'); }}
          onAdFailedToLoad={(error) => { console.warn('[AdMob] Banner failed to load:', error); if (bannerRetryTimer.current) clearTimeout(bannerRetryTimer.current); const delays = [30000, 60000, 120000]; const delay = delays[Math.min(bannerRetryCount.current, delays.length - 1)]; bannerRetryCount.current += 1; bannerRetryTimer.current = setTimeout(() => setBannerRetryKey((value) => value + 1), delay); }}
        />
      </View>
    )}
    </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
 safeArea:{flex:1,backgroundColor:'#071b19',paddingTop:StatusBar.currentHeight ?? 0},
 root:{flex:1,backgroundColor:'#071b19'},
 screen:{flex:1,backgroundColor:'#071b19'},
 content:{paddingHorizontal:16,paddingTop:22,paddingBottom:34,width:'100%',maxWidth:720,alignSelf:'center'},
 back:{alignSelf:'flex-start',paddingVertical:11,paddingHorizontal:16,backgroundColor:'#17392f',borderWidth:1,borderColor:'#48634d',borderRadius:13,marginBottom:20},
 backText:{color:'#e4c477',fontWeight:'900'},
 kicker:{color:'#e2bf70',fontSize:12,fontWeight:'900'},
 title:{color:'#fff8e8',fontSize:28,fontWeight:'900',marginTop:7,marginBottom:18},
 rewardPanel:{backgroundColor:'#0a211e',borderRadius:14,padding:12,marginBottom:14,borderWidth:1,borderColor:'#49634e'},
 rewardPoints:{color:'#f0d28a',fontWeight:'900',textAlign:'right'},
 helpButton:{backgroundColor:'#24483b',padding:12,borderRadius:12,alignItems:'center',marginTop:10},
 helpButtonText:{color:'#f6e6bd',fontWeight:'900'},
 disabled:{opacity:0.45},
 balanceNote:{color:'#bdcbb9',fontSize:12,lineHeight:21,textAlign:'right',marginBottom:11},
 balanceValue:{color:'#f0d28a',fontSize:14,fontWeight:'900',textAlign:'right',marginBottom:13},
 stats:{flexDirection:'row',gap:9,marginBottom:17},
 stat:{flex:1,backgroundColor:'#102c27',borderWidth:1,borderColor:'#365b49',borderRadius:16,padding:13},
 statLabel:{color:'#bdcbb9',fontSize:11,fontWeight:'700'},
 statValue:{color:'#fff5df',fontSize:20,fontWeight:'900',marginTop:7},
 card:{backgroundColor:'#102c27',borderColor:'#3a604d',borderWidth:1,borderRadius:23,padding:19,shadowColor:'#000',shadowOpacity:0.2,shadowRadius:12,elevation:4},
 info:{color:'#e0e4d5',fontSize:14,lineHeight:26,textAlign:'right'},
 primary:{backgroundColor:'#d9b461',padding:16,borderRadius:15,alignItems:'center',marginTop:19,minHeight:54,justifyContent:'center'},
 primaryText:{color:'#142c24',fontWeight:'900',fontSize:15},
 questionHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:18,backgroundColor:'#0a211e',borderRadius:13,padding:12},
 category:{color:'#e4c477',fontSize:12,fontWeight:'900'},
 timer:{color:'#fff1ce',fontWeight:'900',fontSize:17,backgroundColor:'#244a3a',overflow:'hidden',borderRadius:10,paddingHorizontal:12,paddingVertical:7},
 question:{color:'#fff8e8',fontSize:21,fontWeight:'900',lineHeight:34,textAlign:'right',marginBottom:20},
 option:{flexDirection:'row-reverse',alignItems:'center',gap:13,backgroundColor:'#0a211e',borderColor:'#46614e',borderWidth:1,borderRadius:15,padding:15,marginBottom:11,minHeight:58},
 optionLetter:{color:'#e4c477',fontWeight:'900',fontSize:16},
 optionText:{color:'#fff8e8',fontSize:15,fontWeight:'700',flex:1,textAlign:'right',lineHeight:25},
 feedback:{marginTop:9,borderTopWidth:1,borderTopColor:'#49634e',paddingTop:14},
 feedbackText:{color:'#e0e4d5',fontWeight:'900',textAlign:'right',lineHeight:22},
 optionCorrect:{backgroundColor:'#123d2b',borderColor:'#20b76b',borderWidth:2},
 optionWrong:{backgroundColor:'#4a1e26',borderColor:'#e34b59',borderWidth:2},
 correctFeedback:{color:'#49df91'},
 wrongFeedback:{color:'#ff7880'},
 correctAnswerText:{color:'#69e5a1',fontWeight:'900',textAlign:'right',marginTop:9,lineHeight:22},
 message:{color:'#f2d39b',textAlign:'center',marginTop:13,lineHeight:22},
 footnote:{color:'#9cad98',fontSize:11,lineHeight:19,textAlign:'center',marginTop:19},
 adContainer:{alignItems:'center',justifyContent:'center',minHeight:70,paddingTop:6,paddingBottom:4,backgroundColor:'#071b19',borderTopWidth:1,borderTopColor:'#29483c'},
 adDiagnostic:{color:'#d9c99e',fontSize:10,textAlign:'center',marginTop:5,paddingHorizontal:8},

});
