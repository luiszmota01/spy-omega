import { pingupagRequest } from "../../utils/pingupag.js";

const ALLOWED_AMOUNTS = new Set([990, 1490]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  // The supplied API documentation does not define a webhook signature.
  // Treat the incoming payload as untrusted and verify it against the API.
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const reference = String(body.external_id || body.store_reference || "").trim();
  const reportedAmount = Number(body.amount);

  if (!/^spy-[0-9a-f-]{36}$/i.test(reference) ||
      !Number.isSafeInteger(reportedAmount) ||
      !ALLOWED_AMOUNTS.has(reportedAmount)) {
    return res.status(400).json({ error: "Invalid webhook payload." });
  }

  try {
    const query = new URLSearchParams({
      action: "list_transactions",
      external_id: reference,
    });
    const { data } = await pingupagRequest(\`/gateway/v1/query?\${query.toString()}\`, {
      method: "GET",
    });

    const transactions = Array.isArray(data) ? data : (Array.isArray(data?.transactions) ? data.transactions : []);
    const transaction = transactions.find((item) =>
      String(item?.external_id || "") === reference
    );

    if (!transaction) return res.status(404).json({ error: "Transaction not found." });
    if (Number(transaction.amount) !== reportedAmount) {
      return res.status(409).json({ error: "Transaction amount mismatch." });
    }

    const verifiedStatus = String(transaction.status || "").toLowerCase();
    const webhookStatus = String(body.status || "").toLowerCase();
    if (!verifiedStatus || verifiedStatus !== webhookStatus) {
      return res.status(409).json({ error: "Transaction status mismatch." });
    }

    // Acknowledges only a provider-verified event. No automatic access grant
    // is performed until the app has a durable order/entitlement store.
    return res.status(200).json({
      received: true,
      verified: true,
      status: verifiedStatus,
      reference,
    });
  } catch (error) {
    if (error?.message === "PINGUPAG_NOT_CONFIGURED") {
      return res.status(503).json({ error: "Payment provider not configured." });
    }
    return res.status(503).json({ error: "Could not verify webhook with provider." });
  }
}
