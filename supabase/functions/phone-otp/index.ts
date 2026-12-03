import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};

function reply(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeIraqiPhone(value: string): string | null {
  let phone = value.replace(/[\\s()+-]/g, "");
  if (phone.startsWith("00964")) phone = phone.slice(2);
  if (phone.startsWith("07")) phone = "964" + phone.slice(1);
  else if (phone.startsWith("7")) phone = "964" + phone;
  return /^9647\\d{9}$/.test(phone) ? phone : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.match(/^Bearer\\s+(.+)$/i)?.[1];
    if (!token) return reply({ error: "unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("DWILIO_API_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey || !apiKey) {
      return reply({ error: "server_configuration_error" }, 500);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !userData.user) return reply({ error: "unauthorized" }, 401);

    let body: Record<string, unknown>;
    try { body = await req.json(); }
    catch { return reply({ error: "invalid_json" }, 400); }

    const action = body.action;
    const phone = typeof body.phone === "string" ? normalizeIraqiPhone(body.phone) : null;
    if (!phone) return reply({ error: "invalid_iraqi_phone" }, 400);
    if (action !== "send" && action !== "verify") return reply({ error: "invalid_action" }, 400);

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "send") {
      const { data: allowed, error: limitError } = await adminClient.rpc(
        "consume_phone_otp_send",
        { p_user_id: userData.user.id, p_phone: phone },
      );
      if (limitError) return reply({ error: "rate_limit_check_failed" }, 500);
      if (allowed !== true) return reply({ error: "too_many_requests" }, 429);
    }

    const endpoint = action === "send"
      ? "https://api.dwilio.com/api/sms"
      : "https://api.dwilio.com/api/verify";

    const payload: Record<string, string> = { phone };
    if (action === "send") {
      // Current provider integration delivers the code through WhatsApp.
      payload.channel = "whatsapp";
    } else {
      if (typeof body.code !== "string" || !/^\\d{6}$/.test(body.code)) {
        return reply({ error: "invalid_code_format" }, 400);
      }
      payload.code = body.code;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (action === "send") {
      if (!response.ok) {
        return reply({
          error: response.status === 429 ? "too_many_requests" : "otp_send_failed",
        }, response.status === 429 ? 429 : 502);
      }
      return reply({ ok: true, action: "send" }, 202);
    }

    if (!response.ok) {
      return reply({
        error: response.status === 429 ? "too_many_attempts" : "invalid_or_expired_code",
      }, response.status === 429 ? 429 : 400);
    }

    const result = await response.json();
    if (result?.verified !== true) {
      return reply({ error: "invalid_or_expired_code" }, 400);
    }

    const { data: saved, error: saveError } = await adminClient.rpc(
      "confirm_verified_phone",
      { p_user_id: userData.user.id, p_phone: phone },
    );
    if (saveError) {
      const message = saveError.message ?? "";
      if (message.includes("phone_already_verified_by_another_account")) {
        return reply({ error: "phone_already_linked_to_another_account" }, 409);
      }
      if (message.includes("profile_not_found")) {
        return reply({ error: "profile_not_found" }, 404);
      }
      return reply({ error: "phone_verification_save_failed" }, 500);
    }

    return reply({
      ok: true,
      action: "verify",
      verified: true,
      saved: saved?.ok === true,
    });
  } catch {
    return reply({ error: "request_failed" }, 500);
  }
});
