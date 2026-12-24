const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const rootOption = process.argv.indexOf('--root');
const root = rootOption >= 0 ? path.resolve(process.argv[rootOption + 1]) : path.join(__dirname, 'dist');
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const server = http.createServer((request, response) => {
  let file;
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    file = path.resolve(root, '.' + pathname.replaceAll('\\', '/'));
    if (pathname.endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(root + path.sep)) throw new Error('Invalid path');
  } catch {
    response.writeHead(400).end();
    return;
  }
  fs.stat(file, (error, info) => {
    if (error || !info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file)
      .on('error', () => response.destroy())
      .pipe(response);
  });
});

const port = Number(process.env.OFFICE_PORT || 8765);
const url = 'http://127.0.0.1:' + port;
const openBrowser = () => require('node:child_process').execFile('explorer.exe', [url]);
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    openBrowser();
  } else {
    console.error(error.message);
    process.exitCode = 1;
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('Office: ' + url);
  if (process.argv.includes('--open')) openBrowser();
});
