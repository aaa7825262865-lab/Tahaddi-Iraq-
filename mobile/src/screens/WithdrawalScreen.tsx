import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

type Method = 'zain_cash' | 'mastercard';

export default function WithdrawalScreen({ user, onBack }: { user: User; onBack: () => void }) {
  const [balance, setBalance] = useState(0);
  const [verifiedPhone, setVerifiedPhone] = useState(false);
  const [method, setMethod] = useState<Method>('zain_cash');
  const [amount, setAmount] = useState('25000');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');

  async function refresh() {
    const [wallet, profile] = await Promise.all([
      supabase.from('wallets').select('prize_balance').eq('user_id', user.id).maybeSingle(),
      supabase.from('profiles').select('verified_phone, phone_verified_at').eq('id', user.id).maybeSingle(),
    ]);
    if (!wallet.error) setBalance(Number(wallet.data?.prize_balance ?? 0));
    if (!profile.error) setVerifiedPhone(Boolean(profile.data?.verified_phone && profile.data?.phone_verified_at));
    setLoading(false);
  }

  useEffect(() => { void refresh(); }, [user.id]);

  async function submit() {
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < 25000) { setMessage('الحد الأدنى لطلب السحب هو 25,000 دينار.'); return; }
    if (value > balance) { setMessage('المبلغ المطلوب أكبر من رصيد الجوائز المتاح.'); return; }
    if (details.trim().length < 2) { setMessage('أدخل بيانات الاستلام المطلوبة.'); return; }
    setSending(true); setMessage('');
    try {
      const requestKey = 'wd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
      const { data, error } = await supabase.functions.invoke('request-withdrawal', {
        body: { amount: value, method, account_details: details.trim(), request_key: requestKey },
      });
      if (error) throw error;
      if (data?.error) {
        const errors: Record<string, string> = {
          verified_phone_required: 'يجب توثيق رقم الهاتف قبل طلب السحب. خدمة التوثيق غير مفعّلة حالياً.',
          withdrawal_only_for_competition_winners: 'السحب متاح للفائزين الذين أُضيفت جوائزهم إلى رصيد الجوائز فقط.',
          insufficient_prize_balance: 'رصيد الجوائز غير كافٍ لهذا الطلب.',
          withdrawal_already_pending: 'لديك طلب سحب قيد المعالجة بالفعل.',
        };
        throw new Error(errors[data.error] || 'تعذّر إرسال طلب السحب.');
      }
      setMessage('تم تسجيل طلب السحب بنجاح. رقم الطلب: ' + String(data?.withdrawal_id ?? '—'));
      await refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذّر إرسال طلب السحب.'); }
    finally { setSending(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹  العودة</Text></Pressable>
      <Text style={styles.kicker}>تحدّي العراق</Text><Text style={styles.title}>سحب الأرباح</Text>
      {loading ? <ActivityIndicator color="#e7b65a" size="large" /> : <>
        <View style={styles.card}><Text style={styles.label}>رصيد الجوائز المتاح</Text><Text style={styles.balance}>{balance.toLocaleString('en-US')} د.ع</Text><Text style={styles.note}>الحد الأدنى للسحب 25,000 دينار. أرصدة احتساب الإجابات لا تدخل ضمن رصيد السحب.</Text></View>
        {!verifiedPhone && <View style={styles.warning}><Text style={styles.warningText}>يتطلب السحب توثيق رقم الهاتف. خدمة التوثيق مخفية مؤقتاً، لذلك لن تتمكن الحسابات غير الموثقة من إرسال طلب الآن.</Text></View>}
        <View style={styles.card}>
          <Text style={styles.label}>طريقة الاستلام</Text>
          <View style={styles.methods}>
            <Pressable onPress={() => setMethod('zain_cash')} style={[styles.method, method === 'zain_cash' && styles.selected]}><Text style={styles.methodText}>زين كاش</Text></Pressable>
            <Pressable onPress={() => setMethod('mastercard')} style={[styles.method, method === 'mastercard' && styles.selected]}><Text style={styles.methodText}>ماستركارد</Text></Pressable>
          </View>
          <Text style={styles.label}>المبلغ بالدينار العراقي</Text><TextInput value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="25000" placeholderTextColor="#8192a8" style={styles.input}/>
          <Text style={styles.label}>{method === 'zain_cash' ? 'رقم محفظة زين كاش' : 'بيانات بطاقة ماستركارد'}</Text><TextInput value={details} onChangeText={setDetails} placeholder={method === 'zain_cash' ? 'أدخل رقم المحفظة' : 'أدخل البيانات المطلوبة للاستلام'} placeholderTextColor="#8192a8" style={styles.input}/>
          <Pressable disabled={sending || !verifiedPhone || balance < 25000} onPress={() => void submit()} style={[styles.primary, (sending || !verifiedPhone || balance < 25000) && styles.disabled]}>{sending ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>إرسال طلب السحب</Text>}</Pressable>
        </View>
      </>}
      {!!message && <Text style={styles.message}>{message}</Text>}
    </ScrollView>
  );
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#0b1422'},content:{padding:20,paddingTop:48,paddingBottom:36},
 back:{alignSelf:'flex-start',paddingVertical:10,paddingHorizontal:14,backgroundColor:'#17283e',borderRadius:10,marginBottom:18},backText:{color:'#e7b65a',fontWeight:'800'},
 kicker:{color:'#e7b65a',fontSize:12,fontWeight:'800'},title:{color:'#f3f6fb',fontSize:27,fontWeight:'900',marginTop:5,marginBottom:18},
 card:{backgroundColor:'#17283e',borderColor:'#263b55',borderWidth:1,borderRadius:18,padding:18,marginBottom:14},
 label:{color:'#aebdd0',fontSize:12,textAlign:'right',marginTop:10},balance:{color:'#e7b65a',fontSize:26,fontWeight:'900',textAlign:'right',marginTop:8},
 note:{color:'#aebdd0',fontSize:12,lineHeight:21,textAlign:'right',marginTop:12},
 warning:{backgroundColor:'#392d1b',borderColor:'#80622e',borderWidth:1,borderRadius:14,padding:14,marginBottom:14},warningText:{color:'#ffe0a3',fontSize:13,lineHeight:22,textAlign:'right'},
 methods:{flexDirection:'row-reverse',gap:10,marginVertical:12},method:{flex:1,padding:13,borderRadius:11,borderWidth:1,borderColor:'#344b66',alignItems:'center'},selected:{backgroundColor:'#35435a',borderColor:'#e7b65a'},methodText:{color:'#f3f6fb',fontWeight:'800'},
 input:{backgroundColor:'#0d1929',borderColor:'#344b66',borderWidth:1,borderRadius:11,padding:14,color:'#f3f6fb',textAlign:'right',marginTop:8},
 primary:{backgroundColor:'#e7b65a',padding:15,borderRadius:12,alignItems:'center',marginTop:18,minHeight:50,justifyContent:'center'},disabled:{opacity:0.45},primaryText:{color:'#172235',fontWeight:'900',fontSize:15},
 message:{color:'#ffcf99',fontSize:13,lineHeight:22,textAlign:'center',marginTop:12}
});
