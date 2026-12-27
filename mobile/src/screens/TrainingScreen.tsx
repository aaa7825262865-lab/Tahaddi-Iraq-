import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AdEventType, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';
import { initializeAds } from '../lib/admob';
import { supabase } from '../lib/supabase';
import { addRewardPoints, getRewardPoints, spendRewardPoints } from '../lib/rewardPoints';

type Choice = 'A' | 'B' | 'C' | 'D';
type TrainingQuestion = {
  delivery_id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string | null;
  option_d: string | null;
  category?: string | null;
  timer_seconds: number;
  answered_count: number;
};
const labels: Choice[] = ['A', 'B', 'C', 'D'];
const useTestAds = __DEV__ || process.env.EXPO_PUBLIC_ADMOB_TEST_ADS === 'true';
const rewardedUnitId = useTestAds ? TestIds.REWARDED : 'ca-app-pub-4638140789015333/5965039749';

export default function TrainingScreen({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [question, setQuestion] = useState<TrainingQuestion | null>(null);
  const [seconds, setSeconds] = useState(15);
  const [answered, setAnswered] = useState(0);
  const answeredRef = useRef(0);
  const [points, setPoints] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [adStatus, setAdStatus] = useState('جارٍ تجهيز إعلان المكافأة...');
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [selected, setSelected] = useState<Choice | null>(null);
  const [correct, setCorrect] = useState<Choice | null>(null);
  const [hiddenChoices, setHiddenChoices] = useState<Choice[]>([]);
  const [rewardReady, setRewardReady] = useState(false);
  const [rewardLoaded, setRewardLoaded] = useState(false);
  const rewarded = useRef(RewardedAd.createForAdRequest(rewardedUnitId, { requestNonPersonalizedAdsOnly: true })).current;
  const rewardedRetryCount = useRef(0);
  const rewardedRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitted = useRef(false);
  const earnedThisShow = useRef(false);
  const questionRef = useRef<TrainingQuestion | null>(null);
  const sessionRef = useRef<string | null>(null);

  useEffect(() => {
    setPoints(getRewardPoints(userId));
  }, [userId]);

  useEffect(() => {
    let active = true;
    const loaded = rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
      if (active) {
        setRewardLoaded(true);
        rewardedRetryCount.current = 0;
        if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current);
        rewardedRetryTimer.current = null;
        setAdStatus('إعلان المكافأة جاهز للمشاهدة.');
      }
    });
    const earned = rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      if (!active || earnedThisShow.current) return;
      earnedThisShow.current = true;
      setRewardReady(false);
      setPoints(addRewardPoints(userId, 10));
      setMessage('اكتملت مشاهدة الإعلان: أُضيفت 10 نقاط مساعدة.');
    });
    const closed = rewarded.addAdEventListener(AdEventType.CLOSED, () => {
      if (!active) return;
      setRewardLoaded(false);
      earnedThisShow.current = false;
      rewarded.load();
    });
    const failed = rewarded.addAdEventListener(AdEventType.ERROR, (error) => {
      if (!active) return;
      setRewardLoaded(false);
      console.warn('[AdMob] Training rewarded ad failed:', error);
      setAdStatus('الإعلان غير متاح حالياً. سنعيد المحاولة تلقائياً، ويمكنك متابعة التدريب.');
      if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current);
      const delays = [30000, 60000, 120000];
      const delay = delays[Math.min(rewardedRetryCount.current, delays.length - 1)];
      rewardedRetryCount.current += 1;
      rewardedRetryTimer.current = setTimeout(() => { rewardedRetryTimer.current = null; if (active) rewarded.load(); }, delay);
    });
    void (async () => {
      try {
        await initializeAds();
        if (active) rewarded.load();
      } catch (error) {
        console.warn('[AdMob] Training SDK initialization failed:', error);
        if (active) setAdStatus('الإعلانات غير متاحة حالياً. يمكنك متابعة التدريب دونها.');
      }
    })();
    return () => { active = false; if (rewardedRetryTimer.current) clearTimeout(rewardedRetryTimer.current); loaded(); earned(); closed(); failed(); };
  }, [rewarded, userId]);

  async function loadQuestion(id: string) {
    setBusy(true);
    setMessage('');
    setFeedback(null);
    setSelected(null);
    setCorrect(null);
    setHiddenChoices([]);
    submitted.current = false;
    try {
      const { data, error } = await supabase.rpc('training_get_question', { p_session_id: id });
      if (error) throw error;
      if (data?.complete) {
        setQuestion(null);
        setMessage('أكملت الأسئلة المتاحة في بنك التدريب.');
        return;
      }
      if (!data?.delivery_id || !data?.question_text) throw new Error('لم يصل سؤال صالح من الخادم.');
      const next = data as TrainingQuestion;
      questionRef.current = next;
      setQuestion(next);
      setSeconds(Number(next.timer_seconds) || 15);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'تعذّر تحميل السؤال.');
    } finally {
      setBusy(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase.rpc('training_start_session');
        if (error) throw error;
        if (!data?.session_id) throw new Error('تعذّر بدء التدريب.');
        if (!active) return;
        sessionRef.current = data.session_id;
        setSessionId(data.session_id);
        await loadQuestion(data.session_id);
      } catch (e) {
        if (active) { setMessage(e instanceof Error ? e.message : 'تعذّر بدء التدريب.'); setLoading(false); }
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!question || feedback || busy || seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [question, feedback, busy, seconds]);

  useEffect(() => {
    if (question && seconds === 0 && !submitted.current && !busy) void submit(null);
  }, [seconds, question, busy]);

  async function submit(answer: Choice | null) {
    const current = questionRef.current;
    const sid = sessionRef.current;
    if (!current || !sid || submitted.current || busy) return;
    submitted.current = true;
    setBusy(true);
    setSelected(answer);
    try {
      const requestId = 'training-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      const { data, error } = await supabase.rpc('training_submit_answer', {
        p_session_id: sid, p_delivery_id: current.delivery_id, p_answer: answer, p_request_id: requestId,
      });
      if (error) throw error;
      const isCorrect = Boolean(data?.is_correct);
      setFeedback(isCorrect ? 'correct' : 'wrong');
      setCorrect(data?.correct_answer || null);
      // Use the local session count as a fallback if the RPC response omits
      // answered_count (for example, an idempotent/duplicate response).
      const serverCount = Number(data?.answered_count);
      const count = Math.max(answeredRef.current + 1, Number.isFinite(serverCount) ? serverCount : 0);
      answeredRef.current = count;
      setAnswered(count);
      if (count > 0 && count % 10 === 0) setRewardReady(true);
      if (answer === null) setMessage('انتهى الوقت.');
      else setMessage(isCorrect ? 'إجابة صحيحة!' : 'إجابة غير صحيحة.');
    } catch (e) {
      submitted.current = false;
      setMessage(e instanceof Error ? e.message : 'تعذّر تسجيل الإجابة.');
    } finally {
      setBusy(false);
    }
  }

  async function useFiftyFifty() {
    if (!question || points < 10 || busy || feedback) return;
    const { data, error } = await supabase.rpc('training_fifty_fifty', { p_delivery_id: question.delivery_id });
    if (error) { setMessage('تعذّر استخدام المساعدة.'); return; }
    const wrong = Array.isArray(data?.wrong_choices) ? data.wrong_choices as Choice[] : [];
    if (wrong.length !== 2) { setMessage('تعذّر تجهيز الاختيارين.'); return; }
    const remaining = spendRewardPoints(userId, 10);
    if (remaining === null) { setMessage('لا توجد نقاط كافية. تحتاج إلى 10 نقاط.'); return; }
    setHiddenChoices(wrong);
    setPoints(remaining);
  }

  async function showRewardAd() {
    if (!rewardReady || !rewardLoaded || busy) return;
    earnedThisShow.current = false;
    setAdStatus('جارٍ عرض إعلان المكافأة…');
    try {
      await rewarded.show();
    } catch (error) {
      setRewardLoaded(false);
      console.warn('[AdMob] Training rewarded ad could not be shown:', error);
      setAdStatus('تعذّر فتح الإعلان حالياً. حاول لاحقاً.');
      rewarded.load();
    }
  }

  // Derive visibility from the displayed count too, so the reward card cannot
  // disappear if the ready flag is missed during a state update.
  const rewardVisible = rewardReady || (answered > 0 && answered % 10 === 0);

  const options: { key: Choice; value: string | null }[] = [
    { key: 'A', value: question?.option_a ?? null },
    { key: 'B', value: question?.option_b ?? null },
    { key: 'C', value: question?.option_c ?? null },
    { key: 'D', value: question?.option_d ?? null },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>رجوع</Text></Pressable>
        <Text style={styles.title}>الوضع التدريبي</Text>
      </View>
      <View style={styles.stats}>
        <View><Text style={styles.statLabel}>عدد الإجابات</Text><Text accessibilityLabel={'عدد الإجابات ' + answered} style={styles.statValue}>{answered}</Text></View>
        <View><Text style={styles.statLabel}>نقاط المساعدة</Text><Text style={styles.statValue}>{points}</Text></View>
        <View><Text style={styles.statLabel}>الوقت المتبقي</Text><Text style={styles.statValue}>{seconds} ث</Text></View>
      </View>
      {rewardVisible && <View style={styles.rewardCard}>
        <Text style={styles.rewardTitle}>مكافأة التدريب</Text>
        <Text style={styles.rewardText}>شاهد إعلاناً اختيارياً لتحصل على 10 نقاط مساعدة.</Text>
        <Text style={styles.notice}>{adStatus}</Text>
        <Pressable disabled={!rewardLoaded || busy} onPress={showRewardAd} style={[styles.rewardButton, (!rewardLoaded || busy) && styles.disabled]}>
          <Text style={styles.rewardButtonText}>{rewardLoaded ? 'مشاهدة الإعلان والحصول على 10 نقاط' : 'الإعلان غير جاهز حالياً — جارٍ التجهيز'}</Text>
        </Pressable>
      </View>}
      {loading ? <ActivityIndicator color="#e7b65a" size="large" style={{ margin: 35 }} /> : question ? <>
        <View style={styles.card}>
          <Text style={styles.kicker}>{question.category || 'تدريب عام'}</Text>
          <Text style={styles.question}>{question.question_text}</Text>
          {options.filter(item => item.value !== null && item.value !== '').map(item => {
            const hidden = hiddenChoices.includes(item.key);
            const isCorrect = correct === item.key;
            const isSelected = selected === item.key;
            return hidden ? null : (
              <Pressable key={item.key} disabled={!!feedback || busy} onPress={() => void submit(item.key)}
                style={[styles.option, isSelected && feedback === 'correct' && styles.correct,
                  isSelected && feedback === 'wrong' && styles.wrong, feedback && isCorrect && styles.correct]}>
                <Text style={styles.optionText}>{item.key}. {item.value}</Text>
              </Pressable>
            );
          })}
          {feedback && <Text style={styles.feedback}>{correct ? 'الإجابة الصحيحة: ' + correct : 'انتهى الوقت'}</Text>}
          <Pressable disabled={busy || !feedback} onPress={() => sessionId && void loadQuestion(sessionId)} style={[styles.next, (!feedback || busy) && styles.disabled]}>
            <Text style={styles.nextText}>السؤال التالي</Text>
          </Pressable>
          <Pressable disabled={busy || feedback !== null || points < 10} onPress={() => void useFiftyFifty()} style={[styles.help, (busy || feedback !== null || points < 10) && styles.disabled]}>
            <Text style={styles.helpText}>حذف اختيارين خاطئين (10 نقاط)</Text>
          </Pressable>
        </View>
      </> : <View style={styles.card}><Text style={styles.question}>{message || 'لا توجد أسئلة متاحة حالياً.'}</Text><Pressable onPress={onBack} style={styles.next}><Text style={styles.nextText}>العودة للرئيسية</Text></Pressable></View>}
      {!!message && question && <Text style={styles.notice}>{message}</Text>}
      <Text style={styles.disclaimer}>هذا الوضع للتدريب فقط. نقاطه محلية داخل التطبيق ولا تدخل في أرصدة المسابقات أو السحب.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#071b19' },
  content: { padding: 16, paddingTop: 24, paddingBottom: 40, width: '100%', maxWidth: 760, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  back: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#24483b' },
  backText: { color: '#f6e6bd', fontWeight: '800' },
  title: { color: '#fff8e8', fontSize: 23, fontWeight: '900' },
  stats: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#103129', borderColor: '#345b49', borderWidth: 1, borderRadius: 18, padding: 16, marginBottom: 16 },
  statLabel: { color: '#bdcbb9', fontSize: 11, fontWeight: '700' },
  statValue: { color: '#e7c579', fontSize: 20, fontWeight: '900', marginTop: 5 },
  card: { backgroundColor: '#102c27', borderColor: '#365b49', borderWidth: 1, borderRadius: 21, padding: 18, marginBottom: 15 },
  kicker: { color: '#e2bf70', fontSize: 12, fontWeight: '900', marginBottom: 10 },
  question: { color: '#fff8e8', fontSize: 20, fontWeight: '900', lineHeight: 31, marginBottom: 16, textAlign: 'right' },
  option: { backgroundColor: '#1a3b32', borderColor: '#456653', borderWidth: 1, borderRadius: 14, padding: 15, marginTop: 9 },
  optionText: { color: '#fff8e8', fontSize: 15, fontWeight: '700', textAlign: 'right' },
  correct: { backgroundColor: '#185c3c', borderColor: '#47c77d' },
  wrong: { backgroundColor: '#71352e', borderColor: '#f07868' },
  feedback: { color: '#e7c579', fontWeight: '900', textAlign: 'center', marginTop: 14 },
  next: { backgroundColor: '#d8b462', padding: 14, borderRadius: 13, alignItems: 'center', marginTop: 16 },
  nextText: { color: '#172c23', fontWeight: '900' },
  help: { backgroundColor: '#24483b', padding: 13, borderRadius: 13, alignItems: 'center', marginTop: 10 },
  helpText: { color: '#f6e6bd', fontWeight: '800' },
  disabled: { opacity: 0.45 },
  rewardCard: { backgroundColor: '#17372e', borderColor: '#d8b462', borderWidth: 1, borderRadius: 18, padding: 17, marginBottom: 15 },
  rewardTitle: { color: '#f0d28e', fontSize: 17, fontWeight: '900' },
  rewardText: { color: '#d4dfd0', marginTop: 7, lineHeight: 22 },
  rewardButton: { backgroundColor: '#d8b462', borderRadius: 12, padding: 13, alignItems: 'center', marginTop: 13 },
  rewardButtonText: { color: '#172c23', fontWeight: '900', textAlign: 'center' },
  notice: { color: '#f0d28e', textAlign: 'center', marginVertical: 10, lineHeight: 22 },
  disclaimer: { color: '#8fa99a', fontSize: 11, lineHeight: 18, textAlign: 'center', marginTop: 10 },
});
