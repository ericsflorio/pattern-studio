import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PATTERN_STUDIO_PORT || 5173);
const HOST = '127.0.0.1';
const URL_STRING = `http://localhost:${PORT}`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function pingExistingServer() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: HOST, port: PORT, path: '/__app-ping', timeout: 800 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function findBrowserExecutable() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env.LocalAppData || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  for (const exe of candidates) {
    if (exe && fs.existsSync(exe)) {
      return exe;
    }
  }
  return null;
}

function launchBrowserWindow() {
  if (process.env.PATTERN_STUDIO_NO_LAUNCH === '1') return;
  const exe = findBrowserExecutable();
  if (exe) {
    const child = spawn(exe, [`--app=${URL_STRING}`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return;
  }
  const fallback = spawn('cmd.exe', ['/c', 'start', '', URL_STRING], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  fallback.unref();
}

function ensureDistBuilt() {
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) return;
  execFileSync('cmd.exe', ['/c', 'npm.cmd', 'run', 'build'], {
    cwd: ROOT_DIR,
    stdio: 'ignore',
    windowsHide: true,
  });
}

async function main() {
  const alreadyRunning = await pingExistingServer();
  if (alreadyRunning) {
    launchBrowserWindow();
    return;
  }

  ensureDistBuilt();

  let activeClients = 0;
  let hasEverConnected = false;
  let shutdownTimer = null;

  const cancelShutdown = () => {
    if (shutdownTimer) {
      clearTimeout(shutdownTimer);
      shutdownTimer = null;
    }
  };

  const scheduleShutdown = (delayMs) => {
    cancelShutdown();
    shutdownTimer = setTimeout(() => {
      if (activeClients <= 0) {
        server.close(() => process.exit(0));
        // Force exit fallback in case keep-alive sockets linger
        setTimeout(() => process.exit(0), 500).unref();
      }
    }, delayMs);
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/__app-ping') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Pattern-Studio-Desktop': '1',
        'Cache-Control': 'no-store',
      });
      res.end('ok');
      return;
    }

    if (pathname === '/__app-heartbeat') {
      hasEverConnected = true;
      activeClients++;
      cancelShutdown();

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write(': connected\n\n');

      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 15000);

      req.on('close', () => {
        clearInterval(keepAlive);
        activeClients = Math.max(0, activeClients - 1);
        if (activeClients === 0) {
          // Wait briefly so F5 page reloads reconnect without killing the server
          const delay = Number(process.env.PATTERN_STUDIO_SHUTDOWN_MS || 2500);
          scheduleShutdown(delay);
        }
      });
      return;
    }

    if (pathname === '/__app-close') {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      if (activeClients <= 0) {
        const delay = Number(process.env.PATTERN_STUDIO_SHUTDOWN_MS || 1500);
        scheduleShutdown(delay);
      }
      return;
    }

    // Static asset serving from dist/
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let filePath = path.resolve(DIST_DIR, relPath);
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000',
      });
      res.end(data);
    });
  });

  server.listen(PORT, HOST, () => {
    launchBrowserWindow();
    const idleTimeout = Number(process.env.PATTERN_STUDIO_IDLE_TIMEOUT_MS || 45000);
    setTimeout(() => {
      if (!hasEverConnected && activeClients <= 0) {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500).unref();
      }
    }, idleTimeout).unref();
  });
}

void main();
