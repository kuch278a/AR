import type { Plugin, ViteDevServer } from 'vite';
import { networkInterfaces } from 'os';

interface ShareEntry {
  glb: ArrayBuffer;
  usdz: ArrayBuffer;
  timestamp: number;
}

const shareStore = new Map<string, ShareEntry>();
const EXPIRY_MS = 60 * 60 * 1000; // 1 hour

function getLanIpAddress(): string | null {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    const iface = nets[name];
    if (!iface) continue;
    for (const net of iface) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function cleanupExpiredShares(): void {
  const now = Date.now();
  for (const [id, entry] of shareStore.entries()) {
    if (now - entry.timestamp > EXPIRY_MS) {
      shareStore.delete(id);
    }
  }
}

export function lanSharePlugin(): Plugin {
  return {
    name: 'lan-share',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api/server-info', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end();
          return;
        }

        const lanIp = getLanIpAddress();
        const protocol = server.config.server.https ? 'https' : 'http';
        const port = server.config.server.port ?? 5173;

        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            lanIp,
            protocol,
            port,
            baseUrl: lanIp ? `${protocol}://${lanIp}:${port}` : null,
          })
        );
      });

      server.middlewares.use('/api/share', async (req, res, next) => {
        if (req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', (chunk) => chunks.push(chunk));
          req.on('end', () => {
            try {
              const buffer = Buffer.concat(chunks);
              const json = JSON.parse(buffer.toString('utf-8'));
              const { glb, usdz } = json;

              if (!glb || !usdz) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing glb or usdz data' }));
                return;
              }

              const id = `share-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
              shareStore.set(id, {
                glb: Buffer.from(glb, 'base64').buffer,
                usdz: Buffer.from(usdz, 'base64').buffer,
                timestamp: Date.now(),
              });

              cleanupExpiredShares();

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ id }));
            } catch (error) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: 'Failed to process share' }));
            }
          });
          return;
        }

        const match = req.url?.match(/^\/api\/share\/([^/]+)\.(glb|usdz)$/);
        if (req.method === 'GET' && match) {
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
          res.end(Buffer.from(data));
          return;
        }

        next();
      });
    },
  };
}
