# PinguPag payment migration (draft)

This branch isolates the first backend step of the AmploPay -> PinguPag migration.

## Implemented
- Server-side Pix creation at \`POST /api/payment/create\`.
- Fixed allowlist of current offers: R$ 14,90 (1490 cents) and R$ 9,90 (990 cents).
- PinguPag API key is read only from \`PINGUPAG_API_KEY\`; it is never returned to the browser.
- Uses the documented \`source: "api_externa"\` mode, so no productHash is required.
- Returns the existing frontend contract: \`identifier\`, \`transactionId\`, \`pix.code\`, \`pix.image\`, and \`pix.expiresAt\`.
- Webhook handler treats inbound data as untrusted and checks status and amount against the provider query API.

## Not ready for production
The current repository does not contain a durable order/entitlement store or a verified browser payment-status flow. The existing checkout only renders the QR code and copy/paste value; it does not detect approval and grant access. The webhook handler therefore acknowledges a provider-verified event but deliberately does not unlock anything.

Before production cutover, implement and test:
1. A durable order record tied to the generated reference and expected amount.
2. An authenticated status/polling flow for the checkout session.
3. A server-side entitlement grant only after provider-side status is \`approved\`, matching reference and amount.
4. Idempotency for duplicate webhook deliveries and handling for refunds/chargebacks.
5. Frontend copy/error text updated from AmploPay to PinguPag.

## Vercel configuration
Add \`PINGUPAG_API_KEY\` as an encrypted server-side environment variable for Preview first. Do not put it in frontend variables or commit it. Production variables and deployment have not been changed.

No live API request or charge has been made from this branch.
