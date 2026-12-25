import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StatusBar, StyleSheet, Text, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import mobileAds from 'react-native-google-mobile-ads';
import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState('');
  const [referralCode, setReferralCode] = useState('');

  useEffect(() => {
    void mobileAds().initialize().catch((error) => {
      console.warn('Google Mobile Ads initialization failed:', error);
    });
    let mounted = true;
    const readInvite = (url: string | null | undefined) => { if (!url) return; const match = url.match(/tahaddiiraq:\/\/invite\/([A-Za-z0-9]+)/i); if (match?.[1]) setReferralCode(match[1].toUpperCase()); };
    void Linking.getInitialURL().then(readInvite).catch(() => undefined);
    const inviteListener = Linking.addEventListener('url', ({ url }) => readInvite(url));
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setFatal(error.message);
      setSession(data.session);
      setLoading(false);
    }).catch((error) => {
      if (!mounted) return;
      setFatal(error instanceof Error ? error.message : 'تعذّر الاتصال بالخدمة.');
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); inviteListener.remove(); };
  }, []);

  if (loading) return <View style={styles.loading}><StatusBar barStyle="light-content"/><ActivityIndicator size="large" color="#d9b461"/><Text style={styles.loadingText}>جارٍ الاتصال بتحدّي العراق…</Text></View>;
  if (fatal) return <View style={styles.loading}><Text style={styles.error}>{fatal}</Text></View>;
  return <View style={styles.app}><StatusBar barStyle="light-content"/>{session?.user ? <HomeScreen user={session.user}/> : <AuthScreen initialReferralCode={referralCode}/>}</View>;
}

const styles=StyleSheet.create({app:{flex:1,backgroundColor:'#071b19'},loading:{flex:1,backgroundColor:'#071b19',alignItems:'center',justifyContent:'center',gap:14,padding:24},loadingText:{color:'#e0e4d5',fontSize:14,fontWeight:'700'},error:{color:'#ff9a91',textAlign:'center'}});
