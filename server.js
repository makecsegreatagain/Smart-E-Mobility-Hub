const http = require('node:http');
const { readFile, mkdir, rename, writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = __dirname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function createServer({ dataFile = path.join(root, 'data', 'state.json'), ephemeral = false } = {}) {
  let memoryState = null;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/state') {
      if (req.method === 'GET') {
        if (ephemeral) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(memoryState)); return; }
        try { const state = await readFile(dataFile, 'utf8'); res.writeHead(200, { 'content-type': 'application/json' }); res.end(state); }
        catch (error) { if (error.code === 'ENOENT') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('null'); } else { res.writeHead(500); res.end('Could not read demo state'); } }
        return;
      }
      if (req.method !== 'PUT') { res.writeHead(405, { allow: 'GET, PUT' }); res.end(); return; }
      let raw = '';
      try {
        for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) { res.writeHead(413); res.end('State is too large'); return; } }
        const state = JSON.parse(raw);
        if (!state || typeof state !== 'object' || Array.isArray(state)) { res.writeHead(400); res.end('State must be a JSON object'); return; }
        if (ephemeral) { memoryState = state; res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"saved":true}'); return; }
        await mkdir(path.dirname(dataFile), { recursive: true });
        const tempFile = `${dataFile}.${process.pid}.tmp`;
        await writeFile(tempFile, JSON.stringify(state));
        await rename(tempFile, dataFile);
        res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"saved":true}');
      } catch (error) { res.writeHead(error instanceof SyntaxError ? 400 : 500); res.end(error instanceof SyntaxError ? 'Invalid JSON' : 'Could not save demo state'); }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname === '/' ? '/ui/Submit2-UI-Design.html' : url.pathname); }
    catch { res.writeHead(400); res.end(); return; }
    const aliases = { '/app.js': '/ui/app.js', '/domain.js': '/ui/domain.js' };
    pathname = aliases[pathname] || pathname;
    if (!['/ui/Submit2-UI-Design.html', '/ui/app.js', '/ui/domain.js'].includes(pathname)) { res.writeHead(404); res.end('Not found'); return; }
    const file = path.resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) { res.writeHead(403); res.end(); return; }
    try {
      const content = await readFile(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer({ ephemeral: process.env.DEMO_EPHEMERAL === '1' }).listen(port, '127.0.0.1', () => console.log(`Smart E-Mobility UI: http://127.0.0.1:${port}`));
}

module.exports = { createServer };
