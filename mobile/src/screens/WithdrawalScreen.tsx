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
      <View style={styles.heritageBand}>
        <View style={styles.reeds}>
          <View style={[styles.reed,{height:28,transform:[{rotate:'-8deg'}] }]}/>
          <View style={[styles.reed,{height:37}]}/>
          <View style={[styles.reed,{height:25,transform:[{rotate:'9deg'}] }]}/>
          <View style={styles.waterLine}/>
        </View>
        <Text style={styles.heritageCaption}>إلهام من أهوار العراق</Text>
      </View>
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
 heritageBand:{alignSelf:'center',alignItems:'center',marginTop:-9,marginBottom:17,paddingHorizontal:28,paddingVertical:8,borderTopWidth:1,borderBottomWidth:1,borderColor:'#806b3f',minWidth:190},
 reeds:{height:43,flexDirection:'row',alignItems:'flex-end',gap:9},
 reed:{width:4,backgroundColor:'#c9a45a',borderTopLeftRadius:4,borderTopRightRadius:4},
 waterLine:{position:'absolute',bottom:0,left:-8,right:-8,height:3,backgroundColor:'#6c9b85',borderRadius:4},
 heritageCaption:{color:'#c6b98f',fontSize:10,fontWeight:'800',marginTop:6},
 screen:{flex:1,backgroundColor:'#071b19'},
 content:{paddingHorizontal:16,paddingTop:22,paddingBottom:34,width:'100%',maxWidth:680,alignSelf:'center'},
 back:{alignSelf:'flex-start',paddingVertical:11,paddingHorizontal:16,backgroundColor:'#17392f',borderWidth:1,borderColor:'#48634d',borderRadius:13,marginBottom:20},
 backText:{color:'#e4c477',fontWeight:'900'},
 kicker:{color:'#e2bf70',fontSize:12,fontWeight:'900'},
 title:{color:'#fff8e8',fontSize:28,fontWeight:'900',marginTop:7,marginBottom:19},
 card:{backgroundColor:'#102c27',borderColor:'#365b49',borderWidth:1,borderRadius:22,padding:19,marginBottom:15,shadowColor:'#000',shadowOpacity:0.16,shadowRadius:10,elevation:3},
 label:{color:'#c0cbb8',fontSize:12,fontWeight:'800',textAlign:'right',marginTop:11},
 balance:{color:'#f0d28a',fontSize:29,fontWeight:'900',textAlign:'right',marginTop:9},
 note:{color:'#bdcbb9',fontSize:12,lineHeight:22,textAlign:'right',marginTop:12},
 methods:{flexDirection:'row-reverse',flexWrap:'wrap',gap:10,marginVertical:14},
 method:{width:'48%',flexGrow:1,minHeight:52,padding:14,borderRadius:14,borderWidth:1,borderColor:'#48614e',backgroundColor:'#0a211e',alignItems:'center',justifyContent:'center'},
 selected:{backgroundColor:'#35523b',borderColor:'#e0bd70',borderWidth:2},
 methodText:{color:'#fff8e8',fontWeight:'900'},
 input:{backgroundColor:'#091f1c',borderColor:'#476052',borderWidth:1,borderRadius:14,padding:15,color:'#fff8e8',textAlign:'right',marginTop:9,minHeight:53},
 primary:{backgroundColor:'#d9b461',padding:16,borderRadius:15,alignItems:'center',marginTop:19,minHeight:54,justifyContent:'center'},
 disabled:{opacity:0.48},
 primaryText:{color:'#142c24',fontWeight:'900',fontSize:15},
 historyRow:{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',gap:10,borderTopWidth:1,borderTopColor:'#3c5948',paddingTop:14,marginTop:14},
 historyTitle:{color:'#fff8e8',fontWeight:'900',fontSize:13,textAlign:'right'},
 historyAmount:{color:'#f0d28a',fontWeight:'900',fontSize:14},
 historyStatus:{color:'#aee0bd',fontWeight:'900',fontSize:12,marginTop:6},
 message:{color:'#ffd49b',fontSize:13,lineHeight:23,textAlign:'center',marginTop:13}
});
