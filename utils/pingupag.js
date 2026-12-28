const API_BASE_URL = "https://pagamento-processador.org.ua";

export function getPingupagKey() {
  const key = process.env.PINGUPAG_API_KEY;
  if (!key) throw new Error("PINGUPAG_NOT_CONFIGURED");
  return key;
}

export async function pingupagRequest(path, options = {}) {
  const key = getPingupagKey();
  const response = await fetch(new URL(path, API_BASE_URL), {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-API-Key": key,
      ...(options.headers || {}),
    },
    signal: options.signal || AbortSignal.timeout(15000),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error("PINGUPAG_REQUEST_FAILED");
    error.status = response.status;
    error.providerMessage = typeof data?.message === "string" ? data.message : null;
    throw error;
  }
  return { data, status: response.status };
}

export function digits(value) {
  return String(value || "").replace(/\\D/g, "");
}
