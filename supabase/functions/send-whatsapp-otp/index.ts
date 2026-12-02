import { Webhook } from "npm:standardwebhooks@1.0.0";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function normalizePhone(value: string): string | null {
  let digits = value.replace(/[\\s()+-]/g, "");
  if (digits.startsWith("00964")) digits = digits.slice(2);
  if (digits.startsWith("07")) digits = "964" + digits.slice(1);
  else if (digits.startsWith("7")) digits = "964" + digits;
  return /^9647\\d{9}$/.test(digits) ? digits : null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const dwilioKey = Deno.env.get("DWILIO_API_KEY");
  const templateName = Deno.env.get("DWILIO_AUTH_TEMPLATE_NAME");
  const templateLanguage = Deno.env.get("DWILIO_AUTH_TEMPLATE_LANGUAGE");

  if (!hookSecret || !dwilioKey || !templateName || !templateLanguage) {
    return json({ error: "hook_not_configured" }, 500);
  }

  try {
    const rawBody = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const webhook = new Webhook(secret);
    const event = webhook.verify(rawBody, Object.fromEntries(req.headers)) as {
      user?: { phone?: string };
      sms?: { otp?: string };
    };

    const phone = typeof event.user?.phone === "string"
      ? normalizePhone(event.user.phone)
      : null;
    const otp = event.sms?.otp;

    if (!phone || typeof otp !== "string" || !/^\\d{6}$/.test(otp)) {
      return json({ error: "invalid_auth_hook_payload" }, 400);
    }

    const response = await fetch("https://api.dwilio.com/api/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${dwilioKey}`,
        "Content-Type": "application/json",
        ...(req.headers.get("webhook-id")
          ? { "Idempotency-Key": req.headers.get("webhook-id")! }
          : {}),
      },
      body: JSON.stringify({
        to: phone,
        channel: "whatsapp",
        template: {
          name: templateName,
          language: templateLanguage,
          params: [otp],
        },
      }),
    });

    if (!response.ok) {
      // Never log the request body or OTP.
      return json({ error: "whatsapp_delivery_failed" }, 502);
    }

    return new Response(null, { status: 200 });
  } catch {
    // Signature failures and provider errors are deliberately not logged with payload data.
    return json({ error: "invalid_hook_or_delivery_failure" }, 401);
  }
});
