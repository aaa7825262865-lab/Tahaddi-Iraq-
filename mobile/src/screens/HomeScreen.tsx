import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import ChallengeScreen from './ChallengeScreen';
import WithdrawalScreen from './WithdrawalScreen';

type Profile = { display_name: string | null; referral_code: string | null };
type Wallet = { question_balance: number; thursday_question_balance: number; referral_balance: number; points_balance: number; prize_balance: number };
type ChallengeType = 'daily' | 'thursday';

export default function HomeScreen({ user }: { user: User }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [activeChallenge, setActiveChallenge] = useState<ChallengeType | null>(null);
  const [showWithdrawal, setShowWithdrawal] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const [profileResult, walletResult] = await Promise.all([
        supabase.from('profiles').select('display_name, referral_code').eq('id', user.id).maybeSingle(),
        supabase.from('wallets').select('question_balance, thursday_question_balance, referral_balance, points_balance, prize_balance').eq('user_id', user.id).maybeSingle(),
      ]);
      if (!active) return;
      if (profileResult.error || walletResult.error) setNotice('تعذّر تحميل بعض بيانات الحساب. تحقق من سياسات الوصول في Supabase.');
      setProfile(profileResult.data);
      setWallet(walletResult.data);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [user.id]);

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(error.message);
  }

  if (showWithdrawal) return <WithdrawalScreen user={user} onBack={() => { setShowWithdrawal(false); void (async () => { const { data } = await supabase.from('wallets').select('question_balance, thursday_question_balance, referral_balance, points_balance, prize_balance').eq('user_id', user.id).maybeSingle(); if (data) setWallet(data); })(); }} />;

  if (activeChallenge) {
    return <ChallengeScreen challengeType={activeChallenge} onBack={() => { setActiveChallenge(null); setNotice(''); void (async () => { const { data } = await supabase.from('wallets').select('question_balance, thursday_question_balance, referral_balance, points_balance, prize_balance').eq('user_id', user.id).maybeSingle(); if (data) setWallet(data); })(); }} />;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>لوحة اللاعب</Text>
          <Text style={styles.title}>أهلاً {profile?.display_name || user.user_metadata?.display_name || 'بك'}</Text>
          <Text style={styles.muted}>{user.email || user.phone || 'حسابك متصل'}</Text>
        </View>
        <View style={styles.logo}><Text style={styles.logoText}>ت</Text></View>
      </View>
      {loading ? <ActivityIndicator color="#e7b65a" size="large" style={{margin:28}}/> : <>
        <View style={styles.card}><Text style={styles.label}>رمز الدعوة</Text><Text style={styles.code}>{profile?.referral_code || 'غير متوفر'}</Text></View>
        <Text style={styles.sectionTitle}>أرصدتك</Text>
        <View style={styles.grid}>
          <View style={styles.stat}><Text style={styles.label}>رصيد احتساب اليومية</Text><Text style={styles.value}>{wallet?.question_balance ?? 0} د.ع</Text></View>
          <View style={styles.stat}><Text style={styles.label}>رصيد احتساب الخميس</Text><Text style={styles.value}>{wallet?.thursday_question_balance ?? 0} د.ع</Text></View>
          <View style={styles.stat}><Text style={styles.label}>رصيد الدعوات</Text><Text style={styles.value}>{wallet?.referral_balance ?? 0} د.ع</Text></View>
          <View style={styles.stat}><Text style={styles.label}>النقاط</Text><Text style={styles.value}>{wallet?.points_balance ?? 0}</Text></View>
          <View style={styles.stat}><Text style={styles.label}>رصيد الجوائز</Text><Text style={styles.value}>{wallet?.prize_balance ?? 0} د.ع</Text></View>
        </View>
        <Text style={styles.muted}>أرصدة الاحتساب داخلية وغير قابلة للسحب، وتُصفّر وفق قواعد كل مسابقة.</Text>
      </>}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>السحب</Text>
        <Text style={styles.muted}>السحب من رصيد الجوائز للفائزين المعتمدين فقط، دون حد أدنى ودون اشتراط توثيق رقم الهاتف.</Text>
        <Pressable onPress={() => setShowWithdrawal(true)} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>د</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>طلب سحب الأرباح</Text><Text style={styles.challengeSub}>زين كاش أو ماستركارد أو رصيد آسيا أو أثير</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>المسابقات</Text>
        <Text style={styles.muted}>اختر المسابقة للدخول إلى الأسئلة. تُرسل الإجابات إلى الخادم للتحقق منها وتسجيلها.</Text>
        <Pressable onPress={() => setActiveChallenge('daily')} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>ي</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>التحديات اليومية</Text><Text style={styles.challengeSub}>أسئلة يومية ومراحل متتابعة</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setActiveChallenge('thursday')} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>خ</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>تحدّي الخميس</Text><Text style={styles.challengeSub}>الخميس من 6 إلى 10 مساءً • 15 ثانية للسؤال</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
      </View>
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
      <Pressable onPress={signOut} style={styles.logout}><Text style={styles.logoutText}>تسجيل الخروج</Text></Pressable>
    </ScrollView>
  );
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#0b1422'},content:{paddingHorizontal:14,paddingTop:24,paddingBottom:28,width:'100%',maxWidth:760,alignSelf:'center'},
 header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:20},
 kicker:{color:'#e7b65a',fontSize:12,fontWeight:'800'},title:{color:'#f3f6fb',fontSize:25,fontWeight:'900',marginTop:5},
 muted:{color:'#aebdd0',fontSize:12,lineHeight:20,marginTop:5},logo:{width:54,height:54,borderRadius:17,backgroundColor:'#e7b65a',alignItems:'center',justifyContent:'center'},
 logoText:{fontSize:28,fontWeight:'900',color:'#172235'},card:{backgroundColor:'#17283e',borderColor:'#263b55',borderWidth:1,borderRadius:18,padding:18,marginBottom:14},
 label:{color:'#aebdd0',fontSize:12},code:{color:'#e7b65a',fontWeight:'900',fontSize:19,marginTop:7},
 sectionTitle:{color:'#f3f6fb',fontWeight:'900',fontSize:18,marginBottom:12},grid:{flexDirection:'row',flexWrap:'wrap',gap:10,marginBottom:14},
 stat:{width:'48%',flexGrow:1,backgroundColor:'#14243a',borderWidth:1,borderColor:'#263b55',borderRadius:15,padding:15},
 value:{color:'#f3f6fb',fontSize:16,fontWeight:'900',marginTop:8},
 challenge:{flexDirection:'row-reverse',alignItems:'center',gap:12,backgroundColor:'#0d1929',borderWidth:1,borderColor:'#344b66',borderRadius:14,padding:13,marginTop:12},
 challengeIcon:{width:42,height:42,borderRadius:12,backgroundColor:'#e7b65a',alignItems:'center',justifyContent:'center'},
 challengeIconText:{color:'#172235',fontSize:20,fontWeight:'900'},challengeBody:{flex:1},challengeTitle:{color:'#f3f6fb',fontWeight:'900',fontSize:15,textAlign:'right'},
 challengeSub:{color:'#aebdd0',fontSize:11,marginTop:5,textAlign:'right'},chevron:{color:'#e7b65a',fontSize:25,fontWeight:'900'},
 notice:{color:'#ffcf99',fontSize:12,marginVertical:10},logout:{backgroundColor:'#263b55',padding:15,borderRadius:12,alignItems:'center',marginTop:6},
 logoutText:{color:'#f3f6fb',fontWeight:'800'}
});
