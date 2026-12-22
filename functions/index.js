// Cloudflare Pages Function for "/" only (every other path stays static).
// Link-preview crawlers (WhatsApp, Telegram, Signal, Facebook, …) don't run
// the page's JavaScript, so a shared link's reading has to be in the HTML's
// og:/twitter: tags before it is sent. All logic is in ../share-card.mjs.
import { withShareCard } from '../share-card.mjs';

export async function onRequestGet({ request, next }) {
  const res = await next();
  const url = new URL(request.url);
  if (res.status !== 200 || !['d', 'h', 'cr'].some(k => url.searchParams.has(k))) return res;
  const fallback = res.clone();
  try {
    const html = withShareCard(await res.text(), url.searchParams, url.origin);
    const headers = new Headers(res.headers);
    headers.delete('etag'); // belongs to the unmodified file
    headers.delete('content-length');
    return new Response(html, { status: 200, headers });
  } catch (e) {
    return fallback; // a broken preview must never break the page
  }
}
