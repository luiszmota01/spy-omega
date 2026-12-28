import { randomUUID } from "node:crypto";
import { digits, pingupagRequest } from "../../utils/pingupag.js";

const OFFERS = new Map([
  [9.9, { amount: 990, description: "Instaspy - Oferta especial" }],
  [14.9, { amount: 1490, description: "Instaspy - Acesso completo" }],
]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const amountInput = Number(req.body?.amount);
  const offer = OFFERS.get(Math.round(amountInput * 100) / 100);
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const phone = digits(req.body?.phone);
  const document = digits(req.body?.document);

  if (!offer) return res.status(400).json({ error: "Oferta inválida." });
  if (name.length < 2) return res.status(400).json({ error: "Informe seu nome." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Informe um e-mail válido." });
  }
  if (phone.length < 10 || phone.length > 11) {
    return res.status(400).json({ error: "Informe um telefone com DDD." });
  }
  if (![11, 14].includes(document.length)) {
    return res.status(400).json({ error: "Informe um CPF ou CNPJ válido." });
  }

  const reference = \`spy-\${randomUUID()}\`;
  const forwardedHost = req.headers["x-forwarded-host"] || req.headers.host;
  const protocol = req.headers["x-forwarded-proto"] || "https";
  const configuredBase = String(process.env.PUBLIC_BASE_URL || "").trim().replace(/\/$/, "");
  const baseUrl = configuredBase || (forwardedHost ? \`\${protocol}://\${forwardedHost}\` : "");

  const payload = {
    amount: offer.amount,
    currency: "BRL",
    payment_method: "pix",
    description: offer.description,
    reference,
    source: "api_externa",
    customer: { name, email, phone, document },
    ...(baseUrl ? { postback_url: \`\${baseUrl}/api/payment/webhook\` } : {}),
  };

  try {
    const { data, status } = await pingupagRequest("/gateway/v1/transaction", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const transactionId = data?.transaction_id ?? data?.transaction?.id ?? null;
    const pixCode = data?.qr_code ?? data?.transaction?.qr_code ?? null;
    const qrBase64 = data?.qr_code_base64 ?? data?.transaction?.qr_code_base64 ?? null;
    const pixImage = typeof qrBase64 === "string"
      ? (qrBase64.startsWith("data:") ? qrBase64 : \`data:image/png;base64,\${qrBase64}\`)
      : null;

    if (!pixCode) {
      return res.status(502).json({
        error: "A PinguPag não retornou o código Pix. Nenhuma nova tentativa automática foi feita.",
        code: "PINGUPAG_PIX_MISSING",
      });
    }

    return res.status(200).json({
      success: true,
      identifier: reference,
      transactionId,
      status: data?.status || (status === 202 ? "pending" : null),
      transactionStatus: data?.transaction?.status || null,
      pix: {
        code: pixCode,
        image: pixImage,
        expiresAt: data?.expires_at ?? data?.transaction?.expires_at ?? null,
      },
      checkout_url: null,
    });
  } catch (error) {
    if (error?.message === "PINGUPAG_NOT_CONFIGURED") {
      return res.status(503).json({
        error: "Pagamento ainda não configurado.",
        code: "PINGUPAG_NOT_CONFIGURED",
      });
    }
    const status = Number(error?.status);
    return res.status(status >= 400 && status < 500 ? status : 502).json({
      error: "Não foi possível criar o Pix na PinguPag.",
      code: "PINGUPAG_CREATE_FAILED",
      ...(status ? { providerStatus: status } : {}),
    });
  }
}
