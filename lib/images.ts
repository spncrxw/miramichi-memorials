/**
 * Portraits live in Cloudflare Images, under one prefix per project so they
 * stay findable among the account's other images:
 *
 *   miramichi-memorials/obituaries/<obituary id>
 *
 * Delivery uses the account's imagedelivery.net hash and the `mm*` variants
 * declared in alchemy.run.ts.
 */

export const IMAGE_ID_PREFIX = "miramichi-memorials/obituaries/";

const DELIVERY_BASE = "https://imagedelivery.net/PUY-L4aeA0a9Fiz2riGc5w";

/** `mmcard` for listing cards, `mmportrait` for the notice page and social cards. */
export type PortraitVariant = "mmcard" | "mmportrait";

export function imageIdFor(obituaryId: string): string {
  return `${IMAGE_ID_PREFIX}${obituaryId}`;
}

interface PortraitFields {
  image_url: string | null;
  image_id?: string | null;
  image_status?: string | null;
}

/**
 * The URL to show for a notice's portrait, or null for initials. Stored
 * portraits come from Cloudflare Images; stock placeholders show initials;
 * anything not stored yet (a brand-new notice, or a failed copy) falls back to
 * the funeral home's own URL.
 */
export function portraitSrc(o: PortraitFields, variant: PortraitVariant): string | null {
  if (o.image_status === "stored" && o.image_id) {
    return `${DELIVERY_BASE}/${o.image_id}/${variant}`;
  }
  if (o.image_status === "placeholder") return null;
  return o.image_url && /^https:\/\//.test(o.image_url) ? o.image_url : null;
}

/** Stock images some funeral homes use when the family gave no photo. */
export function looksLikeStockImage(url: string): boolean {
  return /\/stock\//i.test(url);
}
