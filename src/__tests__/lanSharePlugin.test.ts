import { describe, it, expect } from 'vitest';
import { lanSharePlugin } from '../vite/lanSharePlugin';

describe('lanSharePlugin', () => {
  it('returns a Vite plugin object', () => {
    const plugin = lanSharePlugin();
    expect(plugin).toHaveProperty('name');
    expect(plugin.name).toBe('lan-share');
    expect(plugin).toHaveProperty('configureServer');
    expect(typeof plugin.configureServer).toBe('function');
  });

  it('plugin has correct structure', () => {
    const plugin = lanSharePlugin();
    expect(plugin).toMatchObject({
      name: 'lan-share',
      configureServer: expect.any(Function),
    });
  });
});
