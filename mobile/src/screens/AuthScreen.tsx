import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { normalizeIraqiPhone, signInWithProvider } from '../lib/auth';

type Mode = 'signup' | 'login' | 'phoneSignup' | 'phoneLogin';

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  function report(text: string, isError = false) { setMessage(text); setError(isError); }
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
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() } } });
        if (authError) throw authError;
        if (!data.session) report('تم إنشاء الطلب. افحص بريدك لتأكيد الحساب ثم سجّل الدخول.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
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
        const { data, error: authError } = await supabase.auth.signUp({
          phone: normalized,
          password,
          options: { data: { display_name: name.trim() } },
        });
        if (authError) throw authError;
        if (!data.session) throw new Error('تم إنشاء الطلب، لكن إعداد تأكيد الهاتف في Supabase ما زال يطلب التحقق. يجب تعطيل تأكيد الهاتف حتى يتم الدخول دون رسالة.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ phone: normalized, password });
        if (authError) throw authError;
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
          <Text style={styles.title}>{mode === 'signup' ? 'أنشئ حسابك' : mode === 'login' ? 'تسجيل الدخول' : 'الدخول برقم الهاتف'}</Text>
          <View style={styles.tabs}>
            <Pressable onPress={() => { setMode('signup'); report(''); }} style={[styles.tab, mode === 'signup' && styles.activeTab]}><Text style={styles.tabText}>حساب جديد</Text></Pressable>
            <Pressable onPress={() => { setMode('login'); report(''); }} style={[styles.tab, mode === 'login' && styles.activeTab]}><Text style={styles.tabText}>دخول</Text></Pressable>
          </View>
          {(mode === 'phoneSignup' || mode === 'phoneLogin') ? <>
            {mode === 'phoneSignup' && <><Text style={styles.label}>الاسم</Text><TextInput value={name} onChangeText={setName} placeholder="اكتب اسمك" placeholderTextColor="#8091a8" style={styles.input} /></>}
            <Text style={styles.label}>رقم الهاتف العراقي</Text>
            <View style={styles.phoneRow}><Text style={styles.prefix}>+964</Text><TextInput value={phone} onChangeText={setPhone} placeholder="7XXXXXXXXX" placeholderTextColor="#8091a8" keyboardType="phone-pad" style={styles.phoneInput} editable={!busy} /></View>
            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أحرف على الأقل" placeholderTextColor="#8091a8" style={styles.input} />
            <Pressable disabled={busy} onPress={submitPhone} style={[styles.primary, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>{mode === 'phoneSignup' ? 'إنشاء الحساب' : 'تسجيل الدخول'}</Text>}</Pressable>
            <Pressable disabled={busy} onPress={() => { setMode(mode === 'phoneSignup' ? 'phoneLogin' : 'phoneSignup'); report(''); }}><Text style={styles.link}>{mode === 'phoneSignup' ? 'لديك حساب؟ تسجيل الدخول برقم الهاتف' : 'ليس لديك حساب؟ إنشاء حساب برقم الهاتف'}</Text></Pressable>
            <Pressable disabled={busy} onPress={() => { setMode('login'); report(''); }}><Text style={styles.link}>العودة إلى طرق الدخول الأخرى</Text></Pressable>
          </> : <>
            {mode === 'signup' && <><Text style={styles.label}>الاسم</Text><TextInput value={name} onChangeText={setName} placeholder="اكتب اسمك" placeholderTextColor="#8091a8" style={styles.input} /></>}
            <Text style={styles.label}>البريد الإلكتروني</Text><TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="name@example.com" placeholderTextColor="#8091a8" style={styles.input} />
            <Text style={styles.label}>كلمة المرور</Text><TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أحرف على الأقل" placeholderTextColor="#8091a8" style={styles.input} />
            <Pressable disabled={busy} onPress={submitEmail} style={[styles.primary, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>{mode === 'signup' ? 'إنشاء الحساب' : 'تسجيل الدخول'}</Text>}</Pressable>
          </>}
          <View style={styles.separator}><View style={styles.line}/><Text style={styles.separatorText}>أو تابع باستخدام</Text><View style={styles.line}/></View>
          <Pressable disabled={busy} onPress={() => run(() => signInWithProvider('google'))} style={styles.social}><Text style={styles.socialText}>G  المتابعة باستخدام Google</Text></Pressable>
          <Pressable disabled={busy} onPress={() => run(() => signInWithProvider('facebook'))} style={styles.social}><Text style={styles.socialText}>f  المتابعة باستخدام Facebook</Text></Pressable>
          <Pressable disabled={busy} onPress={() => { setMode(mode === 'signup' ? 'phoneSignup' : 'phoneLogin'); report(''); }} style={styles.phoneButton}><Text style={styles.link}>الدخول برقم الهاتف وكلمة المرور</Text></Pressable>
          {!!message && <Text style={[styles.message, error && styles.error]}>{message}</Text>}
          <Text style={styles.note}>التسجيل مجاني. لا تشارك كلمة المرور مع أي شخص.</Text>
        </View>
        <Text style={styles.footer}>تحدّي العراق © 2026</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ flex:{flex:1,backgroundColor:'#0b1422'}, page:{flexGrow:1,justifyContent:'center',padding:22,paddingTop:48,paddingBottom:30}, brandMark:{alignSelf:'center',width:62,height:62,borderRadius:19,backgroundColor:'#e7b65a',alignItems:'center',justifyContent:'center'}, brandLetter:{fontSize:34,fontWeight:'900',color:'#172235'}, brand:{fontSize:26,fontWeight:'900',color:'#f3f6fb',textAlign:'center',marginTop:12}, tagline:{fontSize:13,color:'#aebdd0',textAlign:'center',marginTop:4,marginBottom:26}, card:{backgroundColor:'#17283e',borderWidth:1,borderColor:'#263b55',borderRadius:22,padding:20}, kicker:{color:'#e7b65a',fontSize:12,fontWeight:'800'}, title:{fontSize:25,fontWeight:'900',color:'#f3f6fb',marginTop:5,marginBottom:16}, tabs:{flexDirection:'row',backgroundColor:'#0d1929',borderRadius:12,padding:4,marginBottom:12}, tab:{flex:1,padding:11,borderRadius:9,alignItems:'center'}, activeTab:{backgroundColor:'#2a405c'},tabText:{color:'#eaf0f8',fontWeight:'700'},label:{color:'#c7d3e2',fontSize:12,marginTop:12,marginBottom:7,textAlign:'right'},input:{backgroundColor:'#0c1828',borderColor:'#344b66',borderWidth:1,borderRadius:12,padding:14,color:'#fff',textAlign:'right'},primary:{backgroundColor:'#e7b65a',padding:15,borderRadius:12,alignItems:'center',marginTop:16,minHeight:50,justifyContent:'center'},primaryText:{color:'#172235',fontWeight:'900',fontSize:15},disabled:{opacity:0.6},separator:{flexDirection:'row',alignItems:'center',gap:10,marginVertical:18},line:{height:1,backgroundColor:'#344b66',flex:1},separatorText:{color:'#8fa1b8',fontSize:11},social:{borderWidth:1,borderColor:'#405572',borderRadius:12,padding:14,alignItems:'center',marginBottom:10},socialText:{color:'#f3f6fb',fontWeight:'700'},phoneButton:{alignItems:'center',padding:9},link:{color:'#e7b65a',fontWeight:'700',textAlign:'center',marginTop:8},message:{color:'#9be2bd',textAlign:'center',lineHeight:21,marginTop:12},error:{color:'#ff9e9e'},note:{color:'#8497ad',fontSize:11,lineHeight:18,borderTopWidth:1,borderTopColor:'#2a3d55',paddingTop:13,marginTop:14,textAlign:'center'},footer:{color:'#71849b',textAlign:'center',fontSize:11,marginTop:20},phoneRow:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#0c1828',borderColor:'#344b66',borderWidth:1,borderRadius:12,paddingHorizontal:12},prefix:{color:'#e7b65a',fontWeight:'800'},phoneInput:{flex:1,padding:14,color:'#fff',textAlign:'left'}});
