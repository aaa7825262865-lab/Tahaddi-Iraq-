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
  const queryParams = callbackUrl.searchParams;
  const fragmentParams = new URLSearchParams(callbackUrl.hash.startsWith('#') ? callbackUrl.hash.slice(1) : callbackUrl.hash);

  const authError =
    queryParams.get('error_description') ||
    queryParams.get('error') ||
    fragmentParams.get('error_description') ||
    fragmentParams.get('error');
  if (authError) throw new Error(authError);

  // Supabase may return a PKCE authorization code in the query string,
  // or an access/refresh-token pair in the URL fragment.
  const code = queryParams.get('code') || fragmentParams.get('code');
  if (code) {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) throw exchangeError;
    return;
  }

  const access_token = fragmentParams.get('access_token') || queryParams.get('access_token');
  const refresh_token = fragmentParams.get('refresh_token') || queryParams.get('refresh_token');
  if (access_token && refresh_token) {
    const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
    if (sessionError) throw sessionError;
    return;
  }

  const returnedKeys = [...new Set([...queryParams.keys(), ...fragmentParams.keys()])];
  throw new Error(
    returnedKeys.length
      ? `عاد التطبيق من Google لكن لم تصل بيانات جلسة صالحة (المفاتيح المستلمة: ${returnedKeys.join(', ')}).`
      : 'عاد التطبيق من Google دون رمز أو بيانات جلسة. تحقق من رابط العودة وإعدادات OAuth.'
  );
}

export function normalizeIraqiPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('964')) return `+${digits}`;
  if (digits.startsWith('0')) return `+964${digits.slice(1)}`;
  return `+964${digits}`;
}
