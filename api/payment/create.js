import crypto from "node:crypto";

const PINGUPAG_URL = "https://pagamento-processador.org.ua/gateway/v1/transaction";
const ALLOWED_AMOUNTS = new Set([990, 1490]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const amountInCents = Math.round(Number(req.body?.amount) * 100);
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const phone = String(req.body?.phone || "").replace(/\D/g, "");
  const document = String(req.body?.document || "").replace(/\D/g, "");

  if (!ALLOWED_AMOUNTS.has(amountInCents)) return res.status(400).json({ error: "Valor de pagamento inválido." });
  if (name.length < 2) return res.status(400).json({ error: "Informe seu nome." });
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Informe um e-mail válido." });
  if (phone.length < 10 || phone.length > 11) return res.status(400).json({ error: "Informe um telefone válido com DDD." });
  if (![11, 14].includes(document.length)) return res.status(400).json({ error: "Informe um CPF ou CNPJ válido." });

  const apiKey = process.env.PINGUPAG_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "Pagamento ainda não configurado.", code: "PINGUPAG_NOT_CONFIGURED" });

  const reference = "instaspy-" + Date.now() + "-" + crypto.randomUUID().slice(0, 8);
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const protocol = req.headers["x-forwarded-proto"] || "https";
  const publicBaseUrl = String(process.env.PUBLIC_BASE_URL || "").trim().replace(/\/$/, "");
  const postbackUrl = publicBaseUrl ? publicBaseUrl + "/api/payment/webhook" : (host ? protocol + "://" + host + "/api/payment/webhook" : undefined);

  const payload = {
    amount: amountInCents,
    currency: "BRL",
    payment_method: "pix",
    description: amountInCents === 990 ? "Instaspy - Oferta especial" : "Instaspy - Acesso",
    reference,
    source: "api_externa",
    customer: { name, email, phone, document },
    ...(postbackUrl ? { postback_url: postbackUrl } : {}),
  };

  try {
    const response = await fetch(PINGUPAG_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.success === false || data?.status === "error") {
      return res.status(response.status >= 400 && response.status < 500 ? response.status : 502).json({
        error: data?.message || data?.error || "A PinguPag recusou a criação do Pix.",
      });
    }

    const pixCode = data?.qr_code || data?.pix_code || null;
    const pixImage = data?.qr_code_base64 || data?.qr_code_image || null;
    if (!pixCode) {
      console.error("PinguPag response without QR code", { reference, responseKeys: Object.keys(data || {}) });
      return res.status(502).json({ error: "A PinguPag não retornou o código Pix. Tente novamente." });
    }

    return res.status(200).json({
      success: true,
      identifier: reference,
      transactionId: data?.transaction_id ?? data?.id ?? null,
      status: data?.status || "pending",
      pix: { code: pixCode, image: pixImage, expiresAt: data?.expires_at || null },
    });
  } catch (error) {
    console.error("PinguPag request failed", error);
    return res.status(502).json({ error: "Não foi possível conectar à PinguPag." });
  }
}
