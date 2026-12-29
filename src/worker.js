import { SYSTEM_PROMPT, RESPONSE_SCHEMA } from "./prompt.js";

const MAX_BASE64_CHARS = 4_500_000; // ~3.3 MB binary cap
const DEFAULT_DISCLAIMER =
  "TorqRay provides AI cost & estimate guidance only. Always verify safety-critical repairs (brakes, steering, tires, suspension) with a certified technician.";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Pass-Token"
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        app: env.APP_NAME || "TorqRay",
        model: env.GEMINI_MODEL || "gemini-helium",
        quota_enabled: Boolean(env.DB)
      });
    }

    if (url.pathname === "/api/audit" && request.method === "POST") {
      return handleAudit(request, env);
    }

    if (url.pathname === "/api/verify-pass" && request.method === "POST") {
      return handleVerifyPass(request, env);
    }

    if (url.pathname === "/api/webhook/dodo" && request.method === "POST") {
      return handleDodoWebhook(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};

async function handleAudit(request, env) {
  try {
    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: "Server missing GEMINI_API_KEY secret." }, 500);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    const {
      imageBase64,
      mimeType = "image/jpeg",
      vehicleType = "Car",
      vehicle = "",
      location = "",
      currency = "USD"
    } = body || {};

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return jsonResponse({ error: "Please upload a clear photo of the repair quote." }, 400);
    }

    if (imageBase64.length > MAX_BASE64_CHARS) {
      return jsonResponse({ error: "Image is too large. Please try another photo." }, 413);
    }

    const allowedMime = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedMime.includes(mimeType)) {
      return jsonResponse({ error: "Unsupported image format. Use JPG, PNG, or WebP." }, 400);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const ipHash = await sha256Hex(ip);
    const passToken = (request.headers.get("X-Pass-Token") || "").trim();

    if (env.DB) {
      const activePass = passToken ? await getActivePass(env.DB, passToken) : null;
      if (!activePass) {
        const usedScans = await getFreeScanCount(env.DB, ipHash);
        const freeLimit = Math.max(0, Number(env.FREE_SCAN_LIMIT || "1"));
        if (usedScans >= freeLimit) {
          return jsonResponse(
            {
              error: "You have used your free repair quote audit.",
              code: "PAYWALL_REQUIRED",
              checkout_url: env.CHECKOUT_URL || ""
            },
            402
          );
        }
      }
    }

    const userContext = [
      `Vehicle Type: ${sanitize(vehicleType, 30)}`,
      `Vehicle Make/Model/Year: ${sanitize(vehicle, 100) || "Not provided (read from quote)"}`,
      `City/Country: ${sanitize(location, 100) || "Not provided (infer from quote)"}`,
      `Preferred Currency: ${sanitize(currency, 10)}`
    ].join("\n");

    const model = env.GEMINI_MODEL || "gemini-helium";
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }]
        },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Audit this repair quote using the vehicle context below:\n${userContext}`
              },
              {
                inlineData: {
                  mimeType,
                  data: imageBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA
        }
      })
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return jsonResponse(
        { error: "AI audit provider error. Please retry shortly.", detail: errText.slice(0, 300) },
        502
      );
    }

    const geminiData = await geminiRes.json();
    const parts = geminiData?.candidates?.[0]?.content?.parts || [];
    const rawJson = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/```$/, "");

    if (!rawJson) {
      return jsonResponse(
        { error: "Could not read structured items from this photo. Try a sharper, well-lit image." },
        422
      );
    }

    let audit;
    try {
      audit = JSON.parse(rawJson);
    } catch {
      return jsonResponse(
        { error: "Unexpected response format from AI model. Please retry." },
        502
      );
    }

    audit.fairness_score = Math.max(0, Math.min(100, Math.round(Number(audit.fairness_score) || 0)));
    audit.safety_disclaimer = audit.safety_disclaimer || DEFAULT_DISCLAIMER;
    audit.red_flags = Array.isArray(audit.red_flags) ? audit.red_flags : [];
    audit.line_items = Array.isArray(audit.line_items) ? audit.line_items : [];
    audit.questions_to_text_mechanic = Array.isArray(audit.questions_to_text_mechanic)
      ? audit.questions_to_text_mechanic
      : [];

    if (audit.needs_clarification) {
      audit.red_flags.unshift(
        "Some parts or prices on the photo were blurry or cut off — double-check the paper invoice before negotiating."
      );
    }

    const itemSum = audit.line_items.reduce(
      (sum, item) => sum + (Number(item.quoted_price) || 0),
      0
    );
    const quotedTotal = Number(audit?.totals?.quoted_total) || 0;
    if (quotedTotal > 0 && itemSum > 0 && Math.abs(itemSum - quotedTotal) / quotedTotal > 0.25) {
      audit.red_flags.unshift(
        `Math check: visible line items total ${itemSum.toFixed(
          0
        )}, while the quoted total shows ${quotedTotal.toFixed(
          0
        )} — ask the shop to itemize taxes, shop fees, or missing charges.`
      );
    }

    if (env.DB) {
      await logScan(
        env.DB,
        ipHash,
        sanitize(vehicleType, 30),
        audit.vehicle_detected || vehicle,
        audit.currency || currency,
        audit.fairness_score
      );
    }

    return jsonResponse({ audit });
  } catch (err) {
    return jsonResponse({ error: "Failed to process audit.", detail: err.message }, 500);
  }
}

async function handleVerifyPass(request, env) {
  if (!env.DB) {
    return jsonResponse({ valid: false, error: "Pass system not enabled yet (D1 not bound)." }, 400);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ valid: false, error: "Invalid request." }, 400);
  }
  const token = String(body?.token || "").trim();
  if (!token) {
    return jsonResponse({ valid: false, error: "Pass code is required." }, 400);
  }
  const pass = await getActivePass(env.DB, token);
  if (!pass) {
    return jsonResponse({ valid: false, error: "Pass code is invalid or expired." }, 404);
  }
  return jsonResponse({ valid: true, expires_at: pass.expires_at });
}

async function handleDodoWebhook(request, env) {
  if (!env.DB) {
    return jsonResponse({ error: "D1 database not bound." }, 500);
  }

  const rawBody = await request.text();

  if (env.DODO_WEBHOOK_SECRET) {
    const webhookId = request.headers.get("webhook-id") || "";
    const webhookTimestamp = request.headers.get("webhook-timestamp") || "";
    const webhookSignature = request.headers.get("webhook-signature") || "";

    const validSig = await verifyStandardWebhookSignature(
      env.DODO_WEBHOOK_SECRET,
      webhookId,
      webhookTimestamp,
      rawBody,
      webhookSignature
    );
    if (!validSig) {
      return jsonResponse({ error: "Invalid webhook signature." }, 401);
    }
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Invalid webhook payload." }, 400);
  }

  const eventType = event?.type || "";
  if (eventType !== "payment.succeeded") {
    return jsonResponse({ received: true, ignored: eventType });
  }

  const paymentId = String(event?.data?.payment_id || crypto.randomUUID());
  const email = String(event?.data?.customer?.email || "").slice(0, 160);
  const days = Math.max(1, Number(env.PASS_DURATION_DAYS || "7"));
  const token = generatePassCode();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO paid_passes (token, email, provider_payment_id, expires_at)
     VALUES (?, ?, ?, datetime('now', ?))`
  )
    .bind(token, email, paymentId, `+${days} days`)
    .run();

  return jsonResponse({ received: true, pass_created: true });
}

async function getActivePass(db, token) {
  return await db
    .prepare("SELECT token, expires_at FROM paid_passes WHERE token = ? AND expires_at > datetime('now')")
    .bind(token)
    .first();
}

async function getFreeScanCount(db, ipHash) {
  const row = await db
    .prepare("SELECT COUNT(*) AS cnt FROM scans WHERE ip_hash = ?")
    .bind(ipHash)
    .first();
  return Number(row?.cnt || 0);
}

async function logScan(db, ipHash, vehicleType, vehicle, currency, score) {
  await db
    .prepare(
      "INSERT INTO scans (ip_hash, vehicle_type, vehicle, currency, fairness_score) VALUES (?, ?, ?, ?, ?)"
    )
    .bind(
      ipHash,
      String(vehicleType || "").slice(0, 30),
      String(vehicle || "").slice(0, 120),
      String(currency || "").slice(0, 10),
      score
    )
    .run();
}

async function verifyStandardWebhookSignature(secret, id, timestamp, payload, signatureHeader) {
  if (!id || !timestamp || !signatureHeader) return false;
  try {
    const cleanSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
    const keyBytes = Uint8Array.from(atob(cleanSecret), (c) => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const signedContent = `${id}.${timestamp}.${payload}`;
    const sigBuf = await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(signedContent)
    );
    const expected = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
    const signatures = signatureHeader
      .split(" ")
      .map((entry) => entry.split(",")[1])
      .filter(Boolean);
    return signatures.includes(expected);
  } catch {
    return false;
  }
}

function generatePassCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const raw = [...bytes].map((b) => chars[b % chars.length]).join("");
  return `TRQ-${raw.slice(0, 5)}-${raw.slice(5)}`;
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sanitize(value, maxLen) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS
    }
  });
}
