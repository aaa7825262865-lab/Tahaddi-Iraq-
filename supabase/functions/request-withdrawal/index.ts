import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ error: "method_not_allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return out({ error: "unauthorized" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return out({ error: "server_configuration_error" }, 500);

    const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(authorization.slice(7));
    if (authError || !userData.user) return out({ error: "unauthorized" }, 401);

    const body = await req.json();
    const amount = Number(body.amount);
    const method = String(body.method ?? "");
    const details = String(body.account_details ?? "");
    const requestKey = String(body.request_key ?? "");

    if (!Number.isSafeInteger(amount) || amount < 25000
      || !["zain_cash", "mastercard", "asiacell_credit", "atheer"].includes(method)
      || details.trim().length < 2 || details.trim().length > 300
      || requestKey.trim().length < 8 || requestKey.trim().length > 120) {
      return out({ error: "invalid_withdrawal_request" }, 400);
    }

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc("request_withdrawal_server", {
      p_user_id: userData.user.id,
      p_amount: amount,
      p_method: method,
      p_account_details: details,
      p_request_key: requestKey,
    });

    if (error) {
      const message = error.message ?? "";
      const badRequest = [
        "invalid_withdrawal_request", "withdrawal_already_pending",
        "insufficient_prize_balance", "wallet_not_found", "duplicate_request",
      ];
      const forbidden = ["verified_phone_required", "withdrawal_only_for_competition_winners"];
      const known = [...badRequest, ...forbidden].find((code) => message.includes(code));
      return out({ error: known ?? "withdrawal_request_failed" },
        known ? (forbidden.includes(known) ? 403 : 400) : 500);
    }
    return out(data ?? { ok: true });
  } catch {
    return out({ error: "invalid_request" }, 400);
  }
});
