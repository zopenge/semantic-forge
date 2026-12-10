import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const bundleFile = process.argv[2];
assert.ok(bundleFile && process.argv.length === 3, 'Usage: node scripts/serve-csp.ts <browser bundle>');
const bundle = await readFile(bundleFile);
const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.url === '/probe.js') {
    response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    response.end(bundle);
  } else if (request.url === '/') {
    const nonce = randomBytes(18).toString('base64');
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce
        + "' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>SemanticForge CSP check</title>
<h1>SemanticForge CSP check</h1>
<output id="result">Running</output>
<script>document.documentElement.dataset.inlineRan = 'yes'</script>
<script nonce="${nonce}" type="module" src="/probe.js"></script>
</html>`);
  } else {
    response.writeHead(404);
    response.end();
  }
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  console.log('CSP verifier listening on http://127.0.0.1:' + address.port);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close());
