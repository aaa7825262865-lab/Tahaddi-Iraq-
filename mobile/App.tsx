import { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import mobileAds, { AdsConsent } from 'react-native-google-mobile-ads';
import { supabase } from './src/lib/supabase';
import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState('');
  const [adsChecked, setAdsChecked] = useState(false);
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [adsStatus, setAdsStatus] = useState('جارٍ تهيئة الإعلانات…');

  useEffect(() => {
    let active = true;
    async function prepareAds() {
      try {
        const consent = await AdsConsent.gatherConsent();
        if (active && consent.canRequestAds) {
          await mobileAds().initialize();
          if (active) { setAdsEnabled(true); setAdsStatus('تمت تهيئة الإعلانات'); }
        } else if (active) {
          setAdsStatus('الإعلانات غير مفعّلة: لم تسمح حالة الموافقة بطلب الإعلانات.');
        }
      } catch (error) {
        if (active) setAdsStatus(`تعذّرت تهيئة الإعلانات: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        if (active) setAdsChecked(true);
      }
    }
    void prepareAds();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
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
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  if (loading) return <View style={styles.loading}><StatusBar barStyle="light-content"/><ActivityIndicator size="large" color="#d9b461"/><Text style={styles.loadingText}>جارٍ الاتصال بتحدّي العراق…</Text></View>;
  if (fatal) return <View style={styles.loading}><Text style={styles.error}>{fatal}</Text></View>;
  return <View style={styles.app}><StatusBar barStyle="light-content"/>{session?.user ? <HomeScreen user={session.user} adsEnabled={adsEnabled} adsStatus={adsStatus}/> : <AuthScreen/>}</View>;
}

const styles=StyleSheet.create({app:{flex:1,backgroundColor:'#071b19'},loading:{flex:1,backgroundColor:'#071b19',alignItems:'center',justifyContent:'center',gap:14,padding:24},loadingText:{color:'#e0e4d5',fontSize:14,fontWeight:'700'},error:{color:'#ff9a91',textAlign:'center'}});
