import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

const APP_REDIRECT = 'tahaddiiraq://auth/callback';

export async function signInWithProvider(provider: 'google' | 'facebook') {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: APP_REDIRECT, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error('لم يُرجع مزوّد الدخول رابط المصادقة.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, APP_REDIRECT);
  if (result.type !== 'success' || !result.url) {
    if (result.type === 'cancel' || result.type === 'dismiss') return;
    throw new Error('لم تكتمل عملية تسجيل الدخول.');
  }

  const callbackUrl = new URL(result.url);
  const authError = callbackUrl.searchParams.get('error_description') || callbackUrl.searchParams.get('error');
  if (authError) throw new Error(authError);
  const code = callbackUrl.searchParams.get('code');
  if (!code) throw new Error('لم يصل رمز إكمال تسجيل الدخول.');

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
}

export function normalizeIraqiPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('964')) return `+${digits}`;
  if (digits.startsWith('0')) return `+964${digits.slice(1)}`;
  return `+964${digits}`;
}
