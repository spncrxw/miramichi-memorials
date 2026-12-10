-- Portraits are copied into Cloudflare Images (custom id
-- `miramichi-memorials/obituaries/<obituary id>`) so they no longer depend on
-- the funeral homes' CDNs. `image_url` stays the source URL.
--
-- image_status: NULL = not processed yet (or image_url changed since),
-- 'stored' = image_id holds the Cloudflare Images id,
-- 'placeholder' = a stock image (dove, candles, ...), shown as initials,
-- 'failed' = the source image could not be fetched or stored.
ALTER TABLE obituaries ADD COLUMN image_id TEXT;
ALTER TABLE obituaries ADD COLUMN image_status TEXT;

CREATE INDEX IF NOT EXISTS idx_obit_image_pending
  ON obituaries(image_status) WHERE image_url IS NOT NULL;
