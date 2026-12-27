import { connect } from "node:tls";

const TLS_TIMEOUT_MS = 4000;

/**
 * Connects directly to `hostname:port` via TLS (with SNI) and reads the `valid_to`
 * timestamp of the certificate actually presented by the server.
 *
 * Unlike CT log lookups (used on Cloudflare Workers where raw TLS peer inspection is
 * unavailable), this catches misconfigured servers still presenting an old/expired cert
 * even when a newer certificate has already been issued.
 */
export function lookupTlsCertExpiryMs(hostname: string, port = 443, timeoutMs = TLS_TIMEOUT_MS): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };

    const isIp = /^[\d.]+$/.test(hostname) || hostname.includes(":");
    const socket = connect(
      {
        host: hostname,
        port,
        ...(isIp ? {} : { servername: hostname }),
        rejectUnauthorized: false,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          if (!cert?.valid_to) {
            finish(null);
            return;
          }
          const ts = Date.parse(cert.valid_to);
          finish(Number.isFinite(ts) ? ts : null);
        } catch {
          finish(null);
        }
      },
    );

    socket.setTimeout(timeoutMs, () => finish(null));
    socket.once("error", () => finish(null));
  });
}
