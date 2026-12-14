import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite';

interface ShareEntry {
  glb: Buffer;
  usdz: Buffer;
  timestamp: number;
}

const shareStore = new Map<string, ShareEntry>();
const EXPIRY_MS = 60 * 60 * 1000; // 1 hour
const MAX_STORED_SHARES = 20;
const MAX_BODY_BYTES = 45 * 1024 * 1024;

function getLanIpAddress(): string | null {
  const nets = networkInterfaces();
  const candidates: string[] = [];

  for (const name of Object.keys(nets)) {
    const iface = nets[name];
    if (!iface) continue;
    for (const net of iface) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push(net.address);
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
    return score(a) - score(b);
  });
  return candidates[0];
}

function cleanupExpiredShares(): void {
  const now = Date.now();
  for (const [id, entry] of shareStore.entries()) {
    if (now - entry.timestamp > EXPIRY_MS) {
      shareStore.delete(id);
    }
  }
  while (shareStore.size > MAX_STORED_SHARES) {
    const oldestKey = shareStore.keys().next().value;
    if (!oldestKey) break;
    shareStore.delete(oldestKey);
  }
}

function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        aborted = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function attachShareMiddlewares(
  middlewares: Connect.Server,
  getProtocol: () => 'http' | 'https',
  getPort: () => number
): void {
  middlewares.use('/api/server-info', (req, res) => {
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end();
      return;
    }

    const lanIp = getLanIpAddress();
    const protocol = getProtocol();
    const port = getPort();

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(
      JSON.stringify({
        lanIp,
        protocol,
        port,
        baseUrl: lanIp ? `${protocol}://${lanIp}:${port}` : null,
      })
    );
  });

  middlewares.use('/api/share', async (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    const urlPath = (req.url || '').split('?')[0];

    if (req.method === 'POST' && (urlPath === '' || urlPath === '/')) {
      try {
        const json = await readJsonBody(req, MAX_BODY_BYTES);
        const glb = typeof json.glb === 'string' ? json.glb : '';
        const usdz = typeof json.usdz === 'string' ? json.usdz : '';

        if (!glb || !usdz) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Missing glb or usdz data' }));
          return;
        }

        const glbBuffer = Buffer.from(glb, 'base64');
        const usdzBuffer = Buffer.from(usdz, 'base64');
        if (glbBuffer.length === 0 || usdzBuffer.length === 0) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Shared asset buffers cannot be empty' }));
          return;
        }

        const id = `share-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        shareStore.set(id, {
          glb: glbBuffer,
          usdz: usdzBuffer,
          timestamp: Date.now(),
        });

        cleanupExpiredShares();

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ id }));
      } catch (error) {
        const code = error instanceof Error && error.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        res.statusCode = code;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Failed to process share' }));
      }
      return;
    }

    const match = urlPath.match(/^\/([^/]+)\.(glb|usdz)$/);
    if (req.method === 'GET' && match) {
      cleanupExpiredShares();
      const [, id, format] = match;
      const entry = shareStore.get(id);

      if (!entry) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }

      const data = format === 'glb' ? entry.glb : entry.usdz;
      const contentType =
        format === 'glb' ? 'model/gltf-binary' : 'model/vnd.usdz+zip';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', data.byteLength.toString());
      res.setHeader('Cache-Control', 'no-store');
      res.end(data);
      return;
    }

    next();
  });
}

export function lanSharePlugin(): Plugin {
  return {
    name: 'lan-share',
    configureServer(server: ViteDevServer) {
      attachShareMiddlewares(
        server.middlewares,
        () => (server.config.server.https ? 'https' : 'http'),
        () => server.config.server.port ?? 5173
      );
    },
    configurePreviewServer(server: PreviewServer) {
      attachShareMiddlewares(
        server.middlewares,
        () => (server.config.preview.https ? 'https' : 'http'),
        () => server.config.preview.port ?? 4173
      );
    },
  };
}
