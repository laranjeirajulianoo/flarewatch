/**
 * Classifies network, timeout, and TLS/X.509 handshake errors into clear operator-facing messages.
 * Pure domain helper: zero I/O or runtime dependencies.
 */
export function classifyNetworkError(err: unknown, timeoutMs: number): string {
  const msg = err instanceof Error ? err.message : "Network request failed";
  const cause =
    err && typeof err === "object" && "cause" in err && err.cause && typeof err.cause === "object"
      ? (err.cause as { code?: unknown; message?: unknown })
      : null;
  const code = cause && typeof cause.code === "string" ? cause.code : "";
  const causeMsg = cause && typeof cause.message === "string" ? cause.message : "";
  const combined = `${code} ${msg} ${causeMsg}`.toLowerCase();

  if (combined.includes("abort")) {
    return `Timed out after ${timeoutMs}ms`;
  }
  if (
    combined.includes("cert_has_expired") ||
    combined.includes("certificate has expired") ||
    combined.includes("certificate expired") ||
    combined.includes("expired certificate")
  ) {
    return "SSL certificate expired";
  }
  if (
    combined.includes("err_tls_cert_altname_invalid") ||
    combined.includes("hostname/ip does not match") ||
    combined.includes("altname") ||
    combined.includes("certificate hostname")
  ) {
    return "SSL certificate hostname mismatch";
  }
  if (
    combined.includes("self_signed") ||
    combined.includes("self-signed") ||
    combined.includes("unable_to_verify_leaf") ||
    combined.includes("depth_zero_self_signed") ||
    combined.includes("x509") ||
    combined.includes("tls") ||
    combined.includes("certificate") ||
    combined.includes("ssl")
  ) {
    return "SSL/TLS certificate verification failed";
  }
  return msg.slice(0, 240);
}
