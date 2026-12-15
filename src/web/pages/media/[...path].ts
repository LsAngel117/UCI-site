/**
 * same-origin public media proxy.
 *
 * The API owns `/media` (uploaded sermon artwork, notes images, covers). In
 * production Caddy normally routes `/media` directly to the API, but the Astro
 * dev server and standalone web process do not always have that reverse-proxy
 * rule. Proxying the path here keeps image previews and browser downloads on
 * the same origin, so `download` links work consistently in local development.
 */
import type { APIRoute } from 'astro';
import { getApiBaseUrl, getApiTimeoutMs } from '../../lib/api';

const FORWARDED_HEADERS = [
  'content-type',
  'content-length',
  'etag',
  'last-modified',
  'accept-ranges',
  'content-range',
] as const;

async function proxyMedia(
  request: Request,
  url: URL,
  method: 'GET' | 'HEAD',
): Promise<Response> {
  if (!url.pathname.startsWith('/media/')) {
    return new Response('Not found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), getApiTimeoutMs());

  try {
    const upstream = await fetch(
      `${getApiBaseUrl()}${url.pathname}${url.search}`,
      {
        method,
        headers: { accept: request.headers.get('accept') ?? '*/*' },
        signal: controller.signal,
        redirect: 'follow',
      },
    );

    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    headers.set(
      'cache-control',
      upstream.ok
        ? 'public, max-age=31536000, immutable'
        : 'no-store',
    );

    return new Response(method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[uci] media proxy unavailable — answering 503 (${message}).`);
    return new Response('Media unavailable', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export const GET: APIRoute = ({ request, url }) =>
  proxyMedia(request, url, 'GET');

export const HEAD: APIRoute = ({ request, url }) =>
  proxyMedia(request, url, 'HEAD');
