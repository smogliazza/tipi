/**
 * Google simulado para el E2E (solo pruebas; nunca en producción).
 *
 * Imita las rutas que usa el backend con `GOOGLE_OAUTH_TEST_BASE_URL`: la pantalla de
 * autorización, `/token` (verifica PKCE S256) y las claves públicas con las que
 * `google-auth-library` verifica la firma del `id_token` (RS256, `iss`, `aud`, `exp`, `nonce`).
 *
 *   node tests/e2e/support/fake-google.mjs   (puerto: FAKE_GOOGLE_PORT, 4011 por defecto)
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.env.FAKE_GOOGLE_PORT ?? 4011);
const CLIENT_ID = process.env.FAKE_GOOGLE_CLIENT_ID ?? 'tipi-e2e.apps.googleusercontent.com';
const CLIENT_SECRET = process.env.FAKE_GOOGLE_CLIENT_SECRET ?? 'tipi-e2e-secret';
const KID = 'tipi-e2e-key';
const ACCOUNTS = [{ sub: 'e2e-100001', email: 'ana.e2e@example.com', name: 'Ana Prueba' }];

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
/** code → datos de la autorización (un solo uso). */
const codes = new Map();

const b64url = (input) => Buffer.from(input).toString('base64url');
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function idToken(account, nonce) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: CLIENT_ID,
      sub: account.sub,
      email: account.email,
      email_verified: true,
      name: account.name,
      nonce,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signature = sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function readForm(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function chooser(params) {
  const hidden = ['redirect_uri', 'state', 'nonce', 'code_challenge']
    .map((key) => `<input type="hidden" name="${key}" value="${escapeHtml(params.get(key) ?? '')}">`)
    .join('');
  const buttons = ACCOUNTS.map(
    (account, index) =>
      `<button type="submit" name="account" value="${index}">${escapeHtml(account.name)} (${escapeHtml(account.email)})</button>`,
  ).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Google simulado</title></head>
<body><main><h1>Google simulado (solo pruebas)</h1><p>Elegí una cuenta para continuar a TIPI.</p>
<form method="post" action="/o/oauth2/v2/approve">${hidden}${buttons}</form></main></body></html>`;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  try {
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok' });
    if (req.method === 'GET' && url.pathname === '/oauth2/v1/certs') return send(res, 200, { [KID]: publicPem });

    if (req.method === 'GET' && url.pathname === '/o/oauth2/v2/auth') {
      const p = url.searchParams;
      const valid =
        p.get('client_id') === CLIENT_ID &&
        p.get('response_type') === 'code' &&
        p.get('code_challenge_method') === 'S256' &&
        p.get('code_challenge') &&
        p.get('state') &&
        p.get('nonce') &&
        p.get('redirect_uri');
      if (!valid) return send(res, 400, 'Solicitud de autorización inválida', 'text/plain; charset=utf-8');
      return send(res, 200, chooser(p), 'text/html; charset=utf-8');
    }

    if (req.method === 'POST' && url.pathname === '/o/oauth2/v2/approve') {
      const form = await readForm(req);
      const account = ACCOUNTS[Number(form.get('account'))];
      if (!account) return send(res, 400, 'Cuenta desconocida', 'text/plain; charset=utf-8');
      const code = randomBytes(16).toString('hex');
      codes.set(code, {
        account,
        nonce: form.get('nonce'),
        challenge: form.get('code_challenge'),
        redirectUri: form.get('redirect_uri'),
      });
      const target = new URL(form.get('redirect_uri'));
      target.searchParams.set('code', code);
      target.searchParams.set('state', form.get('state'));
      res.writeHead(302, { Location: target.toString() });
      return res.end();
    }

    if (req.method === 'POST' && url.pathname === '/token') {
      const form = await readForm(req);
      const grant = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (
        !grant ||
        form.get('grant_type') !== 'authorization_code' ||
        form.get('client_id') !== CLIENT_ID ||
        form.get('client_secret') !== CLIENT_SECRET ||
        form.get('redirect_uri') !== grant.redirectUri ||
        challenge !== grant.challenge
      ) {
        return send(res, 400, { error: 'invalid_grant' });
      }
      return send(res, 200, {
        access_token: randomBytes(16).toString('hex'),
        id_token: idToken(grant.account, grant.nonce),
        expires_in: 3600,
        token_type: 'Bearer',
        scope: 'openid email profile',
      });
    }
    send(res, 404, { error: 'not_found' });
  } catch {
    send(res, 500, { error: 'server_error' });
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`Google simulado en http://localhost:${PORT}`));
