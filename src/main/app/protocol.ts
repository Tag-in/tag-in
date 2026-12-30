import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { net, protocol } from 'electron';
import { APP_SCHEME } from './app-url.ts';
import { rendererFile } from './renderer-file.ts';

const RENDERER_ROOT = join(import.meta.dirname, '../../../dist/renderer');

const NONCE_PLACEHOLDER = '__CSP_NONCE__';

function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `style-src 'self' 'nonce-${nonce}'`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function registerAppScheme(): void {
  const privileges = { standard: true, secure: true, supportFetchAPI: true };

  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges }]);
}

async function respond(request: Request): Promise<Response> {
  const file = rendererFile(RENDERER_ROOT, request.url);

  if (file === undefined) {
    return new Response(null, { status: 404 });
  }

  const fileUrl = pathToFileURL(file);
  const found = await net.fetch(fileUrl.href);
  const headers = new Headers(found.headers);
  const nonce = randomBytes(16).toString('base64');

  headers.set('Content-Security-Policy', contentSecurityPolicy(nonce));

  if (!file.endsWith('.html')) {
    return new Response(found.body, { status: found.status, headers });
  }

  const template = await found.text();
  const page = template.replaceAll(NONCE_PLACEHOLDER, nonce);

  headers.delete('Content-Length');

  return new Response(page, { status: found.status, headers });
}

export function serveRenderer(): void {
  protocol.handle(APP_SCHEME, respond);
}
