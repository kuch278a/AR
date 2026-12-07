import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import type { Connect, Plugin } from 'vite';

interface SharedAssetRecord {
  id: string;
  label: string;
  glb: Buffer;
  usdz: Buffer;
  createdAt: number;
}

const MAX_BODY_BYTES = 45 * 1024 * 1024;
const MAX_STORED_ASSETS = 20;
const ASSET_TTL_MS = 30 * 60 * 1000;

export function getLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }

  return Array.from(new Set(ips)).sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
    return score(a) - score(b);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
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
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function sanitizeFilename(raw: string): string {
  return (raw || 'depth2ar-model')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'depth2ar-model';
}

export function createLanShareMiddleware(): Connect.NextHandleFunction {
  const store = new Map<string, SharedAssetRecord>();

  const pruneExpired = () => {
    const now = Date.now();
    for (const [id, entry] of store.entries()) {
      if (now - entry.createdAt > ASSET_TTL_MS) {
        store.delete(id);
      }
    }
    while (store.size > MAX_STORED_ASSETS) {
      const oldestKey = store.keys().next().value;
      if (!oldestKey) break;
      store.delete(oldestKey);
    }
  };

  return async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

    if (req.method === 'GET' && urlPath === '/api/server-info') {
      sendJson(res, 200, { lanIps: getLanIpv4Addresses() });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/share') {
      try {
        const parsed = (await readJsonBody(req, MAX_BODY_BYTES)) as {
          label?: unknown;
          glbBase64?: unknown;
          usdzBase64?: unknown;
        };

        if (
          typeof parsed?.glbBase64 !== 'string' ||
          typeof parsed?.usdzBase64 !== 'string' ||
          !parsed.glbBase64 ||
          !parsed.usdzBase64
        ) {
          sendJson(res, 400, { error: 'Both glbBase64 and usdzBase64 are required.' });
          return;
        }

        const glb = Buffer.from(parsed.glbBase64, 'base64');
        const usdz = Buffer.from(parsed.usdzBase64, 'base64');
        if (glb.length === 0 || usdz.length === 0) {
          sendJson(res, 400, { error: 'Shared asset buffers cannot be empty.' });
          return;
        }

        pruneExpired();
        const id = crypto.randomBytes(5).toString('hex');
        const label =
          typeof parsed.label === 'string' ? sanitizeFilename(parsed.label) : 'depth2ar-model';

        store.set(id, {
          id,
          label,
          glb,
          usdz,
          createdAt: Date.now(),
        });

        sendJson(res, 200, {
          id,
          glbPath: `api/share/${id}.glb`,
          usdzPath: `api/share/${id}.usdz`,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'BAD_REQUEST';
        if (msg === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Shared asset exceeds 45 MB limit.' });
        } else {
          sendJson(res, 400, { error: 'Invalid share payload.' });
        }
      }
      return;
    }

    const match = /^\/api\/share\/([a-f0-9]+)\.(glb|usdz)$/.exec(urlPath);
    if (req.method === 'GET' && match) {
      pruneExpired();
      const [, id, ext] = match;
      const entry = store.get(id);
      if (!entry) {
        sendJson(res, 404, { error: 'Shared asset not found or expired.' });
        return;
      }

      res.statusCode = 200;
      res.setHeader('Cache-Control', 'no-store');
      if (ext === 'glb') {
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Content-Disposition', `inline; filename="${entry.label}.glb"`);
        res.end(entry.glb);
      } else {
        res.setHeader('Content-Type', 'model/vnd.usdz+zip');
        res.setHeader('Content-Disposition', `inline; filename="${entry.label}.usdz"`);
        res.end(entry.usdz);
      }
      return;
    }

    next();
  };
}

export function lanSharePlugin(): Plugin {
  const middleware = createLanShareMiddleware();
  return {
    name: 'depth2ar-lan-share',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
