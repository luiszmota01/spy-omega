export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Payment status processing is intentionally out of scope for this gateway-only migration.
  // Acknowledge PinguPag postbacks without triggering any unlock or fulfillment action.
  return res.status(200).json({ received: true });
}
