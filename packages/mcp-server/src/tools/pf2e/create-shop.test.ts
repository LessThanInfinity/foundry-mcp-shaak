import { describe, expect, it, vi } from 'vitest';
import { PF2eCreateShopTools } from './create-shop.js';

function make() {
  const logger: any = { info: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => logger };
  const foundryClient: any = { query: vi.fn().mockResolvedValue({ success: true }) };
  return { tools: new PF2eCreateShopTools({ foundryClient, logger }), foundryClient };
}

describe('pf2e-create-shop', () => {
  it('creates a new shop from a name', async () => {
    const { tools, foundryClient } = make();
    await tools.handleCreateShop({ name: 'Shop', items: [{ name: 'Longsword' }] });
    expect(foundryClient.query).toHaveBeenCalled();
  });

  it('adds stock to an existing shop by actor', async () => {
    const { tools, foundryClient } = make();
    const res: any = await tools.handleCreateShop({ actor: 'abc', items: [{ name: 'Rapier' }] });
    expect(res.success).toBe(true);
    expect(foundryClient.query.mock.calls[0][1]).toMatchObject({ actor: 'abc' });
  });

  it('needs a name or an actor, but not both', async () => {
    const { tools, foundryClient } = make();
    const none: any = await tools.handleCreateShop({ items: [{ name: 'Rapier' }] });
    expect(none.success).toBe(false);
    const both: any = await tools.handleCreateShop({
      name: 'A',
      actor: 'b',
      items: [{ name: 'Rapier' }],
    });
    expect(both.success).toBe(false);
    expect(foundryClient.query).not.toHaveBeenCalled();
  });
});
