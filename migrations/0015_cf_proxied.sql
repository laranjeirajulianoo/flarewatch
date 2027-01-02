-- Track whether an HTTP monitor target is served behind Cloudflare's proxy
-- (detected via cf-ray/server response headers) so operators can spot
-- same-network correlation during Cloudflare edge outages.
ALTER TABLE monitors ADD COLUMN cf_proxied INTEGER NOT NULL DEFAULT 0;
