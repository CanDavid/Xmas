import { safeUrl } from './domain';

export interface ProductHint { name?: string; price?: string; reference?: string; image?: string }
function findProduct(node: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      const match = findProduct(entry);
      if (match) return match;
    }
  } else if (node && typeof node === 'object') {
    const record = node as Record<string, unknown>;
    if (record['@type'] === 'Product' || (Array.isArray(record['@type']) && record['@type'].includes('Product'))) return record;
    if (record['@graph']) return findProduct(record['@graph']);
  }
}

export async function productHint(value: string) {
  const url = safeUrl(value);
  if (!url || url.protocol !== 'https:' || !['drim.es','toysrus.es','juguettos.com','amazon.es'].includes(url.hostname.replace(/^www\./, ''))) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url.href, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null;
    // A detached template keeps the shop markup inert and prevents subresource requests.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    for (const script of template.content.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const product = findProduct(JSON.parse(script.textContent ?? ''));
        if (!product) continue;
        const offer = (Array.isArray(product.offers) ? product.offers[0] : product.offers) as Record<string, unknown> | undefined;
        const price = String(offer?.price ?? '').replace('.', ',');
        const image = Array.isArray(product.image) ? product.image[0] : product.image;
        const reference = product.gtin13 ?? product.gtin ?? product.sku ?? product.mpn;
        const result: ProductHint = {
          name: typeof product.name === 'string' ? product.name.slice(0, 160) : undefined,
          price: offer?.priceCurrency === 'EUR' && /^\d+(,\d{1,2})?$/.test(price) ? price : undefined,
          reference: typeof reference === 'string' ? reference.slice(0, 160) : undefined,
          image: typeof image === 'string' && safeUrl(image)?.protocol === 'https:' ? image : undefined,
        };
        return result;
      } catch { /* Other structured data blocks can still contain a product. */ }
    }
    return null;
  } catch { return null; } finally { clearTimeout(timeout); }
}
