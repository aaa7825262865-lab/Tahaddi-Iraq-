import { Webhook } from "npm:standardwebhooks@1.0.0";

const corsHeaders = {
  "Content-Type": "application/json",
};

function json(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function normalizeIraqiPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let phone = value.replace(/[\s()+-]/g, "");
  if (phone.startsWith("00964")) phone = phone.slice(2);
  if (phone.startsWith("+")) phone = phone.slice(1);
  if (phone.startsWith("07")) phone = "964" + phone.slice(1);
  else if (phone.startsWith("7")) phone = "964" + phone;
  return /^9647\d{9}$/.test(phone) ? phone : null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const dwilioApiKey = Deno.env.get("DWILIO_API_KEY");
  if (!hookSecret || !dwilioApiKey) {
    return json({ error: "server_configuration_error" }, 500);
  }

  const payload = await req.text();
  try {
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const webhook = new Webhook(secret);
    const event = webhook.verify(payload, Object.fromEntries(req.headers)) as {
      user?: { phone?: string };
      sms?: { otp?: string };
    };

    const phone = normalizeIraqiPhone(event.user?.phone);
    const otp = event.sms?.otp;
    if (!phone || typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return json({ error: "invalid_hook_payload" }, 400);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let response: Response;
    try {
      response = await fetch("https://api.dwilio.com/api/sms", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${dwilioApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone,
          channel: "whatsapp",
          code: otp,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      // Do not log the phone number, OTP, provider body, or credentials.
      return json({ error: "message_provider_failed" }, 502);
    }

    return new Response(null, { status: 200 });
  } catch {
    // Signature verification failures and malformed events must never send a message.
    return json({ error: "invalid_hook_signature_or_payload" }, 401);
  }
});
