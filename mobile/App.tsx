import { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState('');

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setFatal(error.message);
      setSession(data.session);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  if (loading) return <View style={styles.loading}><StatusBar barStyle="light-content"/><ActivityIndicator size="large" color="#e7b65a"/><Text style={styles.loadingText}>جارٍ الاتصال بتحدّي العراق…</Text></View>;
  if (fatal) return <View style={styles.loading}><Text style={styles.error}>{fatal}</Text></View>;
  return <View style={styles.app}><StatusBar barStyle="light-content" backgroundColor="#0b1422"/>{session?.user ? <HomeScreen user={session.user}/> : <AuthScreen/>}</View>;
}

const styles=StyleSheet.create({app:{flex:1,backgroundColor:'#0b1422'},loading:{flex:1,backgroundColor:'#0b1422',alignItems:'center',justifyContent:'center',gap:14,padding:24},loadingText:{color:'#c7d3e2',fontSize:14},error:{color:'#ff9e9e',textAlign:'center'}});
