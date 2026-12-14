import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, ViteDevServer } from 'vite';
import { describe, expect, it } from 'vitest';
import { lanSharePlugin } from '../vite/lanSharePlugin';

interface RegisteredHandler {
  route: string;
  fn: Connect.NextHandleFunction;
}

function createMockServer() {
  const handlers: RegisteredHandler[] = [];
  const server = {
    config: {
      server: { https: true, port: 5173 },
      preview: { https: false, port: 4173 },
    },
    middlewares: {
      use(route: string, fn: Connect.NextHandleFunction) {
        handlers.push({ route, fn });
      },
    },
  } as unknown as ViteDevServer;

  return { server, handlers };
}

function invokeRoute(
  handlers: RegisteredHandler[],
  route: string,
  method: string,
  subUrl: string,
  body?: string
): Promise<{ statusCode: number; headers: Record<string, string>; body: Buffer }> {
  const match = handlers.find((h) => h.route === route);
  if (!match) {
    throw new Error(`Route ${route} not registered`);
  }

  return new Promise((resolve) => {
    const req = new EventEmitter() as IncomingMessage;
    req.method = method;
    req.url = subUrl;

    const headers: Record<string, string> = {};
    const chunks: Buffer[] = [];
    const res = {
      statusCode: 200,
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value;
      },
      end(chunk?: string | Buffer) {
        if (chunk !== undefined) {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        }
        resolve({
          statusCode: res.statusCode,
          headers,
          body: Buffer.concat(chunks),
        });
      },
    } as unknown as ServerResponse;

    void match.fn(req, res, () => {
      res.statusCode = 404;
      res.end('Not handled');
    });

    if (body !== undefined) {
      req.emit('data', Buffer.from(body));
      req.emit('end');
    }
  });
}

describe('lanSharePlugin', () => {
  it('registers dev and preview middlewares', () => {
    const plugin = lanSharePlugin();
    expect(plugin.name).toBe('lan-share');
    expect(typeof plugin.configureServer).toBe('function');
    expect(typeof plugin.configurePreviewServer).toBe('function');
  });

  it('serves /api/server-info and handles /api/share GLB/USDZ round-trip', async () => {
    const { server, handlers } = createMockServer();
    const plugin = lanSharePlugin();
    (plugin.configureServer as (srv: ViteDevServer) => void)(server);

    const infoRes = await invokeRoute(handlers, '/api/server-info', 'GET', '');
    expect(infoRes.statusCode).toBe(200);
    const info = JSON.parse(infoRes.body.toString('utf8'));
    expect(info.protocol).toBe('https');
    expect(info.port).toBe(5173);

    const glbBytes = Buffer.from('glTF-test-payload');
    const usdzBytes = Buffer.from('PK-usdz-test-payload');

    const postRes = await invokeRoute(
      handlers,
      '/api/share',
      'POST',
      '',
      JSON.stringify({
        glb: glbBytes.toString('base64'),
        usdz: usdzBytes.toString('base64'),
      })
    );
    expect(postRes.statusCode).toBe(200);
    const { id } = JSON.parse(postRes.body.toString('utf8'));
    expect(id).toMatch(/^share-/);

    const getGlb = await invokeRoute(handlers, '/api/share', 'GET', `/${id}.glb`);
    expect(getGlb.statusCode).toBe(200);
    expect(getGlb.headers['content-type']).toBe('model/gltf-binary');
    expect(getGlb.body.equals(glbBytes)).toBe(true);

    const getUsdz = await invokeRoute(handlers, '/api/share', 'GET', `/${id}.usdz`);
    expect(getUsdz.statusCode).toBe(200);
    expect(getUsdz.headers['content-type']).toBe('model/vnd.usdz+zip');
    expect(getUsdz.body.equals(usdzBytes)).toBe(true);
  });
});
