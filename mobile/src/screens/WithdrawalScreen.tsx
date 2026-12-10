import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

type Method = 'zain_cash' | 'mastercard' | 'asiacell_credit' | 'atheer';
type Withdrawal = { id: number; amount: number; method: Method; status: string; created_at: string; received_at: string | null };

const methodLabels: Record<Method, string> = {
  zain_cash: 'زين كاش',
  mastercard: 'ماستركارد',
  asiacell_credit: 'رصيد آسيا',
  atheer: 'رصيد أثير',
};

export default function WithdrawalScreen({ user, onBack }: { user: User; onBack: () => void }) {
  const [balance, setBalance] = useState(0);
  const [method, setMethod] = useState<Method>('zain_cash');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [requests, setRequests] = useState<Withdrawal[]>([]);

  async function refresh() {
    const [wallet, history] = await Promise.all([
      supabase.from('wallets').select('prize_balance').eq('user_id', user.id).maybeSingle(),
      supabase.from('withdrawal_requests').select('id, amount, method, status, created_at, received_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
    ]);
    if (!wallet.error) setBalance(Number(wallet.data?.prize_balance ?? 0));
    if (!history.error) setRequests((history.data ?? []) as Withdrawal[]);
    setLoading(false);
  }

  useEffect(() => { void refresh(); }, [user.id]);

  async function submit() {
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value <= 0) {
      setMessage('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    if (value > balance) {
      setMessage('المبلغ المطلوب أكبر من رصيد الجوائز المتاح.');
      return;
    }
    if (details.trim().length < 2) {
      setMessage('أدخل بيانات الاستلام المطلوبة.');
      return;
    }
    setSending(true); setMessage('');
    try {
      const requestKey = 'wd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
      const { data, error } = await supabase.functions.invoke('request-withdrawal', {
        body: { amount: value, method, account_details: details.trim(), request_key: requestKey },
      });
      if (error) throw error;
      if (data?.error) {
        const errors: Record<string, string> = {
          withdrawal_only_for_competition_winners: 'السحب متاح للفائزين الذين أُضيفت جوائزهم إلى رصيد الجوائز فقط.',
          insufficient_prize_balance: 'رصيد الجوائز غير كافٍ لهذا الطلب.',
          withdrawal_already_pending: 'لديك طلب سحب قيد المعالجة بالفعل.',
        };
        throw new Error(errors[data.error] || 'تعذّر إرسال طلب السحب.');
      }
      setMessage('تم تسجيل طلب السحب بنجاح. رقم الطلب: ' + String(data?.withdrawal_id ?? '—'));
      setAmount('');
      setDetails('');
      await refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذّر إرسال طلب السحب.'); }
    finally { setSending(false); }
  }

  const statusLabel = (status: string) => ({ pending: 'بانتظار التحويل', approved: 'قيد الإجراء', paid: 'تم الاستلام', rejected: 'مرفوض' }[status] || status);
  const dateLabel = (value: string) => new Date(value).toLocaleString('ar-IQ');
  const detailLabel = method === 'mastercard' ? 'رقم البطاقة أو بيانات الاستلام المطلوبة' : 'رقم الهاتف أو الحساب المستلم';
  const detailPlaceholder = method === 'mastercard'
    ? 'أدخل بيانات الاستلام فقط، ولا تدخل CVV أو الرقم السري أو رمز OTP'
    : method === 'asiacell_credit' ? 'أدخل رقم آسيا المراد تعبئته'
    : method === 'atheer' ? 'أدخل رقم أثير المراد تعبئته'
    : 'أدخل رقم محفظة زين كاش';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹  العودة</Text></Pressable>
      <Text style={styles.kicker}>تحدّي العراق</Text><Text style={styles.title}>سحب الأرباح</Text>
      {loading ? <ActivityIndicator color="#e7b65a" size="large" /> : <>
        <View style={styles.card}><Text style={styles.label}>رصيد الجوائز المتاح</Text><Text style={styles.balance}>{balance.toLocaleString('en-US')} د.ع</Text><Text style={styles.note}>لا يوجد حد أدنى للسحب. يمكنك طلب أي مبلغ متاح في رصيد الجوائز. لا يُشترط توثيق رقم الهاتف.</Text></View>
        <View style={styles.card}>
          <Text style={styles.label}>طريقة الاستلام</Text>
          <View style={styles.methods}>
            {(['zain_cash', 'mastercard', 'asiacell_credit', 'atheer'] as Method[]).map((item) => (
              <Pressable key={item} onPress={() => setMethod(item)} style={[styles.method, method === item && styles.selected]}><Text style={styles.methodText}>{methodLabels[item]}</Text></Pressable>
            ))}
          </View>
          <Text style={styles.label}>المبلغ بالدينار العراقي</Text><TextInput value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="أدخل المبلغ المطلوب" placeholderTextColor="#8192a8" style={styles.input}/>
          <Text style={styles.label}>{detailLabel}</Text><TextInput value={details} onChangeText={setDetails} placeholder={detailPlaceholder} placeholderTextColor="#8192a8" style={styles.input}/>
          <Pressable disabled={sending || balance <= 0} onPress={() => void submit()} style={[styles.primary, (sending || balance <= 0) && styles.disabled]}>{sending ? <ActivityIndicator color="#172235"/> : <Text style={styles.primaryText}>إرسال طلب السحب</Text>}</Pressable>
        </View>
      </>}
      <View style={styles.card}>
        <Text style={styles.label}>سجل طلبات السحب</Text>
        {requests.length === 0 ? <Text style={styles.note}>لا توجد طلبات سحب سابقة.</Text> : requests.map((item) => (
          <View key={item.id} style={styles.historyRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.historyTitle}>طلب رقم {item.id} · {methodLabels[item.method] || item.method}</Text>
              <Text style={styles.note}>{dateLabel(item.created_at)}</Text>
              {item.received_at ? <Text style={styles.note}>تاريخ الاستلام: {dateLabel(item.received_at)}</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.historyAmount}>{Number(item.amount).toLocaleString('en-US')} د.ع</Text>
              <Text style={styles.historyStatus}>{statusLabel(item.status)}</Text>
            </View>
          </View>
        ))}
      </View>
      {!!message && <Text style={styles.message}>{message}</Text>}
    </ScrollView>
  );
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#0b1422'},content:{paddingHorizontal:14,paddingTop:24,paddingBottom:28,width:'100%',maxWidth:680,alignSelf:'center'},
 back:{alignSelf:'flex-start',paddingVertical:10,paddingHorizontal:14,backgroundColor:'#17283e',borderRadius:10,marginBottom:18},backText:{color:'#e7b65a',fontWeight:'800'},
 kicker:{color:'#e7b65a',fontSize:12,fontWeight:'800'},title:{color:'#f3f6fb',fontSize:27,fontWeight:'900',marginTop:5,marginBottom:18},
 card:{backgroundColor:'#17283e',borderColor:'#263b55',borderWidth:1,borderRadius:18,padding:18,marginBottom:14},
 label:{color:'#aebdd0',fontSize:12,textAlign:'right',marginTop:10},balance:{color:'#e7b65a',fontSize:26,fontWeight:'900',textAlign:'right',marginTop:8},
 note:{color:'#aebdd0',fontSize:12,lineHeight:21,textAlign:'right',marginTop:12},
 methods:{flexDirection:'row-reverse',flexWrap:'wrap',gap:10,marginVertical:12},method:{width:'48%',flexGrow:1,padding:13,borderRadius:11,borderWidth:1,borderColor:'#344b66',alignItems:'center'},selected:{backgroundColor:'#35435a',borderColor:'#e7b65a'},methodText:{color:'#f3f6fb',fontWeight:'800'},
 input:{backgroundColor:'#0d1929',borderColor:'#344b66',borderWidth:1,borderRadius:11,padding:14,color:'#f3f6fb',textAlign:'right',marginTop:8},
 primary:{backgroundColor:'#e7b65a',padding:15,borderRadius:12,alignItems:'center',marginTop:18,minHeight:50,justifyContent:'center'},disabled:{opacity:0.45},primaryText:{color:'#172235',fontWeight:'900',fontSize:15},
 historyRow:{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',gap:10,borderTopWidth:1,borderTopColor:'#344b66',paddingTop:12,marginTop:12},historyTitle:{color:'#f3f6fb',fontWeight:'800',fontSize:13,textAlign:'right'},historyAmount:{color:'#e7b65a',fontWeight:'900',fontSize:14},historyStatus:{color:'#aee0bd',fontWeight:'800',fontSize:12,marginTop:5},
 message:{color:'#ffcf99',fontSize:13,lineHeight:22,textAlign:'center',marginTop:12}
});
