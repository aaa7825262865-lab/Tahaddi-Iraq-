import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { normalizeIraqiPhone, signInWithProvider } from '../lib/auth';

type Mode = 'signup' | 'login' | 'phoneSignup' | 'phoneLogin';

export default function AuthScreen({ initialReferralCode = '' }: { initialReferralCode?: string }) {
  const [mode, setMode] = useState<Mode>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => { if (initialReferralCode) setReferralCode(initialReferralCode); }, [initialReferralCode]);

  function report(text: string, isError = false) { setMessage(text); setError(isError); }
  async function applyReferral(userId: string, rawCode: string) { const code = rawCode.trim().toUpperCase(); if (!code) return; const { data: inviter, error: lookupError } = await supabase.from('profiles').select('id').eq('referral_code', code).maybeSingle(); if (lookupError) throw lookupError; if (!inviter) throw new Error('رمز الدعوة غير صحيح.'); if (inviter.id === userId) throw new Error('لا يمكنك استخدام رمز دعوتك الخاص.'); const { error: applyError } = await supabase.rpc('apply_referral_server', { p_inviter_id: inviter.id, p_invited_id: userId }); if (applyError && !/already|duplicate|unique/i.test(applyError.message)) throw applyError; }
  function validateSignupPassword(value: string) {
    if (value.length < 8) throw new Error('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.');
    if (!/[a-z]/.test(value)) throw new Error('أضف حرفاً إنجليزياً صغيراً واحداً على الأقل (a-z).');
    if (!/[A-Z]/.test(value)) throw new Error('أضف حرفاً إنجليزياً كبيراً واحداً على الأقل (A-Z).');
    if (!/[0-9]/.test(value)) throw new Error('أضف رقماً واحداً على الأقل (0-9).');
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); report('');
    try { await action(); } catch (e) { report(e instanceof Error ? e.message : 'حدث خطأ غير متوقع.', true); }
    finally { setBusy(false); }
  }

  async function submitEmail() {
    await run(async () => {
      if (!email.trim() || password.length < 8) throw new Error('أدخل البريد وكلمة مرور من 8 أحرف على الأقل.');
      if (mode === 'signup') validateSignupPassword(password);
      if (mode === 'signup') {
        if (!name.trim()) throw new Error('اكتب اسمك أولاً.');
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim(), referral_code_entered: referralCode.trim().toUpperCase() || null } } });
        if (authError) throw authError;
        const createdUserId = data.user?.id;
        if (data.session && referralCode.trim()) {
          if (!createdUserId) throw new Error('تعذّر تحديد الحساب بعد إنشاء التسجيل.');
          await applyReferral(createdUserId, referralCode);
        }
        if (!data.session) report('تم إنشاء الطلب. افحص بريدك لتأكيد الحساب ثم سجّل الدخول.');
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        if (!data.user) throw new Error('تعذّر تحديد الحساب بعد تسجيل الدخول.');
        const pendingCode = String(data.user.user_metadata?.referral_code_entered || referralCode);
        if (pendingCode) await applyReferral(data.user.id, pendingCode);
      }
    });
  }

  async function submitPhone() {
    await run(async () => {
      const normalized = normalizeIraqiPhone(phone);
      if (!/^\+9647\d{9}$/.test(normalized)) throw new Error('أدخل رقم هاتف عراقي صحيحاً يبدأ بـ 7 ويتكون من 10 أرقام.');
      if (password.length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      if (mode === 'phoneSignup') validateSignupPassword(password);
      if (mode === 'phoneSignup') {
        if (!name.trim()) throw new Error('اكتب اسمك أولاً.');
        const { data, error: authError } = await supabase.auth.signUp({ phone: normalized, password, options: { data: { display_name: name.trim(), referral_code_entered: referralCode.trim().toUpperCase() || null } } });
        if (authError) throw authError;
        if (!data.session) throw new Error('تم إنشاء الطلب، لكن تأكيد الهاتف ما زال مفعّلاً في Supabase. يلزم تعطيله للدخول دون رمز تحقق.');
        if (!data.user) throw new Error('تعذّر تحديد الحساب بعد إنشاء التسجيل.');
        if (referralCode.trim()) await applyReferral(data.user.id, referralCode);
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ phone: normalized, password });
        if (authError) throw authError;
        if (!data.user) throw new Error('تعذّر تحديد الحساب بعد تسجيل الدخول.');
        const pendingCode = String(data.user.user_metadata?.referral_code_entered || referralCode);
        if (pendingCode) await applyReferral(data.user.id, pendingCode);
      }
    });
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.brandMark}><Text style={styles.brandLetter}>ت</Text></View>
        <Text style={styles.brand}>تحدّي العراق</Text>
        <Text style={styles.tagline}>المعرفة تبدأ بسؤال</Text>
        <View style={styles.card}>
          <Text style={styles.kicker}>مرحباً بك</Text>
          <Text style={styles.title}>{mode === 'signup' ? 'أنشئ حسابك' : mode === 'login' ? 'تسجيل الدخول' : mode === 'phoneSignup' ? 'إنشاء حساب بالهاتف' : 'الدخول برقم الهاتف'}</Text>
          <View style={styles.tabs}>
            <Pressable onPress={() => { setMode('signup'); report(''); }} style={[styles.tab, mode === 'signup' && styles.activeTab]}><Text style={styles.tabText}>حساب جديد</Text></Pressable>
            <Pressable onPress={() => { setMode('login'); report(''); }} style={[styles.tab, mode === 'login' && styles.activeTab]}><Text style={styles.tabText}>دخول</Text></Pressable>
          </View>
          {(mode === 'phoneSignup' || mode === 'phoneLogin') ? <>
            {mode === 'phoneSignup' && <><Text style={styles.label}>الاسم</Text><TextInput value={name} onChangeText={setName} placeholder="اكتب اسمك" placeholderTextColor="#8091a8" style={styles.input} /><Text style={styles.label}>رمز دعوة صديق (اختياري)</Text><TextInput value={referralCode} onChangeText={setReferralCode} autoCapitalize="characters" placeholder="أدخل رمز الدعوة" placeholderTextColor="#8091a8" style={styles.input} /></>}
            <Text style={styles.label}>رقم الهاتف العراقي</Text>
            <View style={styles.phoneRow}><Text style={styles.prefix}>+964</Text><TextInput value={phone} onChangeText={setPhone} placeholder="7XXXXXXXXX" placeholderTextColor="#8091a8" keyboardType="phone-pad" style={styles.phoneInput} editable={!busy} /></View>
            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أحرف على الأقل" placeholderTextColor="#8091a8" style={styles.input} />
            <Pressable disabled={busy} onPress={submitPhone} style={[styles.primary, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>{mode === 'phoneSignup' ? 'إنشاء الحساب' : 'تسجيل الدخول'}</Text>}</Pressable>
            <Pressable disabled={busy} onPress={() => { setMode(mode === 'phoneSignup' ? 'phoneLogin' : 'phoneSignup'); report(''); }}><Text style={styles.link}>{mode === 'phoneSignup' ? 'لديك حساب؟ تسجيل الدخول برقم الهاتف' : 'ليس لديك حساب؟ إنشاء حساب برقم الهاتف'}</Text></Pressable>
            <Pressable disabled={busy} onPress={() => { setMode('login'); report(''); }}><Text style={styles.link}>العودة إلى طرق الدخول الأخرى</Text></Pressable>
          </> : <>
            {mode === 'signup' && <><Text style={styles.label}>الاسم</Text><TextInput value={name} onChangeText={setName} placeholder="اكتب اسمك" placeholderTextColor="#8091a8" style={styles.input} /><Text style={styles.label}>رمز دعوة صديق (اختياري)</Text><TextInput value={referralCode} onChangeText={setReferralCode} autoCapitalize="characters" placeholder="أدخل رمز الدعوة" placeholderTextColor="#8091a8" style={styles.input} /></>}
            <Text style={styles.label}>البريد الإلكتروني</Text><TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="name@example.com" placeholderTextColor="#8091a8" style={styles.input} />
            <Text style={styles.label}>كلمة المرور</Text><TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أحرف على الأقل" placeholderTextColor="#8091a8" style={styles.input} />
            <Pressable disabled={busy} onPress={submitEmail} style={[styles.primary, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>{mode === 'signup' ? 'إنشاء الحساب' : 'تسجيل الدخول'}</Text>}</Pressable>
            <Pressable disabled={busy} onPress={() => { setMode(mode === 'signup' ? 'phoneSignup' : 'phoneLogin'); report(''); }}><Text style={styles.link}>{mode === 'signup' ? 'إنشاء حساب باستخدام رقم الهاتف' : 'الدخول باستخدام رقم الهاتف وكلمة المرور'}</Text></Pressable>
          </>}
          <View style={styles.separator}><View style={styles.line}/><Text style={styles.separatorText}>أو تابع باستخدام</Text><View style={styles.line}/></View>
          <Pressable disabled={busy} onPress={() => run(async () => { await signInWithProvider('google'); const { data } = await supabase.auth.getUser(); if (data.user && referralCode.trim()) await applyReferral(data.user.id, referralCode); })} style={styles.social}><Text style={styles.socialText}>G  المتابعة باستخدام Google</Text></Pressable>
          {!!message && <Text style={[styles.message, error && styles.error]}>{message}</Text>}
          <Text style={styles.note}>التسجيل مجاني. لا تشارك كلمة المرور مع أي شخص.</Text>
        </View>
        <Text style={styles.footer}>تحدّي العراق © 2026</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
 flex:{flex:1,backgroundColor:'#071b19'},
 page:{flexGrow:1,justifyContent:'center',paddingHorizontal:18,paddingTop:28,paddingBottom:30,width:'100%',maxWidth:560,alignSelf:'center'},
 brandMark:{alignSelf:'center',width:76,height:76,borderRadius:25,backgroundColor:'#d6ad58',borderWidth:2,borderColor:'#f0d99a',alignItems:'center',justifyContent:'center',shadowColor:'#000',shadowOpacity:0.28,shadowRadius:16,elevation:8},
 brandLetter:{fontSize:42,fontWeight:'900',color:'#102a25'},
 brand:{fontSize:29,fontWeight:'900',color:'#f8f2df',textAlign:'center',marginTop:14,letterSpacing:0.2},
 tagline:{fontSize:13,color:'#c6b98f',textAlign:'center',marginTop:5,marginBottom:28},
 card:{backgroundColor:'#102c27',borderWidth:1,borderColor:'#48634d',borderRadius:26,padding:21,shadowColor:'#000',shadowOpacity:0.24,shadowRadius:18,elevation:7},
 kicker:{color:'#dfbd70',fontSize:12,fontWeight:'900',letterSpacing:0.5},
 title:{fontSize:25,fontWeight:'900',color:'#fff9e9',marginTop:7,marginBottom:18},
 tabs:{flexDirection:'row',backgroundColor:'#091e1b',borderRadius:14,padding:4,marginBottom:14,borderWidth:1,borderColor:'#29483d'},
 tab:{flex:1,padding:12,borderRadius:11,alignItems:'center'},
 activeTab:{backgroundColor:'#d4ad5b'},
 tabText:{color:'#e6dfca',fontWeight:'800'},
 label:{color:'#d6d0bc',fontSize:12,fontWeight:'700',marginTop:13,marginBottom:8,textAlign:'right'},
 input:{backgroundColor:'#091f1c',borderColor:'#476052',borderWidth:1,borderRadius:14,padding:15,color:'#fff9e9',textAlign:'right',minHeight:52},
 primary:{backgroundColor:'#d9b461',padding:16,borderRadius:14,alignItems:'center',marginTop:18,minHeight:54,justifyContent:'center',shadowColor:'#000',shadowOpacity:0.18,shadowRadius:8,elevation:3},
 primaryText:{color:'#142b23',fontWeight:'900',fontSize:15},
 disabled:{opacity:0.58},
 separator:{flexDirection:'row',alignItems:'center',gap:10,marginVertical:19},
 line:{height:1,backgroundColor:'#476052',flex:1},
 separatorText:{color:'#b4b99f',fontSize:11},
 social:{borderWidth:1,borderColor:'#617463',backgroundColor:'#18382f',borderRadius:14,padding:15,alignItems:'center',marginBottom:10,minHeight:50,justifyContent:'center'},
 socialText:{color:'#fff9e9',fontWeight:'800'},
 phoneButton:{alignItems:'center',padding:9},
 link:{color:'#e3c477',fontWeight:'800',textAlign:'center',marginTop:11,lineHeight:20},
 message:{color:'#9fe0b5',textAlign:'center',lineHeight:22,marginTop:13},
 error:{color:'#ff9a91'},
 note:{color:'#b2bda9',fontSize:11,lineHeight:19,borderTopWidth:1,borderTopColor:'#365447',paddingTop:14,marginTop:16,textAlign:'center'},
 footer:{color:'#8fa496',textAlign:'center',fontSize:11,marginTop:22},
 phoneRow:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#091f1c',borderColor:'#476052',borderWidth:1,borderRadius:14,paddingHorizontal:13},
 prefix:{color:'#e3c477',fontWeight:'900'},
 phoneInput:{flex:1,padding:15,color:'#fff9e9',textAlign:'left'}
});
