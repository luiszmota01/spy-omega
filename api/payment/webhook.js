import { pingupagRequest, digits } from "../../utils/pingupag.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Webhook payloads are untrusted: the supplied documentation does not define
  // a signature/header verification scheme. Confirm status with the API instead.
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const reference = String(body.external_id || body.store_reference || "").trim();
  const reportedAmount = Number(body.amount);

  if (!reference || !Number.isSafeInteger(reportedAmount) || reportedAmount <= 0) {
    return res.status(400).json({ error: "Invalid webhook payload." });
  }

  try {
    const query = new URLSearchParams({
      action: "list_transactions",
      external_id: reference,
    });
    const { data } = await pingupagRequest(`/gateway/v1/query?${query.toString()}`, {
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
    if (verifiedStatus !== webhookStatus) {
      return res.status(409).json({ error: "Transaction status mismatch." });
    }

    // This endpoint only acknowledges a provider-verified event. It does NOT
    // grant site access: the current repository has no durable order/entitlement
    // store or authenticated payment-status flow. That must be added before
    // claiming automatic post-payment unlock.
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
