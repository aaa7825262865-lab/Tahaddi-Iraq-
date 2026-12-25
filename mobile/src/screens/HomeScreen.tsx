import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import ChallengeScreen from './ChallengeScreen';
import WithdrawalScreen from './WithdrawalScreen';
import TrainingScreen from './TrainingScreen';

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
  const [showTraining, setShowTraining] = useState(false);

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

  async function inviteFriend() {
    const code = profile?.referral_code;
    const message = code
      ? `جرّب تطبيق تحدّي العراق!\nرابط الدعوة: tahaddiiraq://invite/${code}\nرمز الدعوة عند التسجيل: ${code}\nتحميل التطبيق: https://play.google.com/store/apps/details?id=com.tahaddiiq.app`
      : 'جرّب تطبيق تحدّي العراق وشاركنا التحدّي!';
    try { await Share.share({ message }); }
    catch { setNotice('تعذّرت مشاركة الدعوة حالياً.'); }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(error.message);
  }

  if (showTraining) return <TrainingScreen userId={user.id} onBack={() => setShowTraining(false)} />;

  if (showWithdrawal) return <WithdrawalScreen user={user} onBack={() => { setShowWithdrawal(false); void (async () => { const { data } = await supabase.from('wallets').select('question_balance, thursday_question_balance, referral_balance, points_balance, prize_balance').eq('user_id', user.id).maybeSingle(); if (data) setWallet(data); })(); }} />;

  if (activeChallenge) {
    return <ChallengeScreen challengeType={activeChallenge} userId={user.id} onBack={() => { setActiveChallenge(null); setNotice(''); void (async () => { const { data } = await supabase.from('wallets').select('question_balance, thursday_question_balance, referral_balance, points_balance, prize_balance').eq('user_id', user.id).maybeSingle(); if (data) setWallet(data); })(); }} />;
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
        <View style={styles.card}><View style={styles.inviteHeading}><Text style={styles.inviteIcon}>♧</Text><Text style={styles.label}>ادعُ صديقاً</Text></View><Text style={styles.code}>{profile?.referral_code || 'رمز الدعوة غير متوفر'}</Text><Text style={styles.muted}>شارك التطبيق ورمز دعوتك مع أصدقائك.</Text><Pressable onPress={inviteFriend} style={styles.inviteButton}><Text style={styles.inviteButtonText}>مشاركة الدعوة</Text></Pressable></View>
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
        <Pressable onPress={() => setShowWithdrawal(true)} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>د</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>طلب سحب الأرباح</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>التدريب</Text>
        <Pressable onPress={() => setShowTraining(true)} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>ت</Text></View>
          <View style={styles.challengeBody}>
            <Text style={styles.challengeTitle}>الوضع التدريبي</Text>
            <Text style={styles.muted}>تدرّب على الأسئلة واستخدم نقاط المساعدة دون التأثير على أرصدة المسابقات.</Text>
          </View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>المسابقات</Text>
        <Pressable onPress={() => setActiveChallenge('daily')} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>ي</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>التحديات اليومية</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setActiveChallenge('thursday')} style={styles.challenge}>
          <View style={styles.challengeIcon}><Text style={styles.challengeIconText}>خ</Text></View>
          <View style={styles.challengeBody}><Text style={styles.challengeTitle}>تحدّي الخميس</Text></View>
          <Text style={styles.chevron}>‹</Text>
        </Pressable>
      </View>
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
      <Pressable onPress={signOut} style={styles.logout}><Text style={styles.logoutText}>تسجيل الخروج</Text></Pressable>
    </ScrollView>
  );
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#071b19'},
 content:{paddingHorizontal:16,paddingTop:25,paddingBottom:34,width:'100%',maxWidth:760,alignSelf:'center'},
 header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:22,backgroundColor:'#103129',borderWidth:1,borderColor:'#345b49',borderRadius:23,padding:18},
 kicker:{color:'#e2bf70',fontSize:12,fontWeight:'900',letterSpacing:0.4},
 title:{color:'#fff8e8',fontSize:25,fontWeight:'900',marginTop:7},
 muted:{color:'#bdcbb9',fontSize:12,lineHeight:21,marginTop:6},
 logo:{width:60,height:60,borderRadius:21,backgroundColor:'#d9b461',borderWidth:2,borderColor:'#f1d99a',alignItems:'center',justifyContent:'center'},
 logoText:{fontSize:31,fontWeight:'900',color:'#122c24'},
 card:{backgroundColor:'#102c27',borderColor:'#365b49',borderWidth:1,borderRadius:21,padding:18,marginBottom:15,shadowColor:'#000',shadowOpacity:0.15,shadowRadius:10,elevation:3},
 label:{color:'#c0cbb8',fontSize:12,fontWeight:'700'},
 code:{color:'#e4c477',fontWeight:'900',fontSize:21,marginTop:9,letterSpacing:1},
 inviteHeading:{flexDirection:'row-reverse',alignItems:'center',gap:9},
 inviteIcon:{color:'#e4c477',fontSize:25,fontWeight:'900'},
 inviteButton:{backgroundColor:'#d8b462',padding:13,borderRadius:13,alignItems:'center',marginTop:13},
 inviteButtonText:{color:'#142c24',fontWeight:'900'},
 sectionTitle:{color:'#fff8e8',fontWeight:'900',fontSize:19,marginBottom:13},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:10,marginBottom:15},
 stat:{width:'48%',flexGrow:1,backgroundColor:'#0a211e',borderWidth:1,borderColor:'#355849',borderRadius:17,padding:16,minHeight:88},
 value:{color:'#f4dfaa',fontSize:17,fontWeight:'900',marginTop:9},
 challenge:{flexDirection:'row-reverse',alignItems:'center',gap:13,backgroundColor:'#0a211e',borderWidth:1,borderColor:'#3c604d',borderRadius:16,padding:14,marginTop:12,minHeight:70},
 challengeIcon:{width:45,height:45,borderRadius:14,backgroundColor:'#d8b15e',alignItems:'center',justifyContent:'center'},
 challengeIconText:{color:'#142c24',fontSize:21,fontWeight:'900'},
 challengeBody:{flex:1},
 challengeTitle:{color:'#fff8e8',fontWeight:'900',fontSize:15,textAlign:'right'},
 challengeSub:{color:'#b7c5b4',fontSize:11,marginTop:5,textAlign:'right'},
 chevron:{color:'#e2bf70',fontSize:27,fontWeight:'900'},
 notice:{color:'#ffd49b',fontSize:12,marginVertical:11,lineHeight:20},
 logout:{backgroundColor:'#203f34',borderWidth:1,borderColor:'#52705a',padding:16,borderRadius:15,alignItems:'center',marginTop:7},
 logoutText:{color:'#f8f1df',fontWeight:'900'}
});
