/**
 * Connection Status panel.
 *
 * Opened from Game Settings → Foundry MCP Bridge → "Open Connection Status", or from a macro
 * with `game.modules.get('foundry-mcp-bridge').api?.openStatus()` / `foundryMCPBridge.openStatus()`.
 *
 * Shows whether this world is connected to the MCP server, whether it is the ACTIVE world
 * (the one Claude talks to) or on standby, and every world the server knows about, with a
 * button to make this world the active one.
 *
 * Built on ApplicationV2 (Foundry v13+, no jQuery) so it does not depend on the legacy
 * Application classes that are being removed.
 */

import { MODULE_ID } from './constants.js';
import { formatDiagnostics, STATUS_CHANGED_HOOK } from './bridge-status.js';

function bridge(): any {
  return (window as any).foundryMCPBridge;
}

/**
 * Defined lazily because the Application classes only exist once Foundry has loaded; the
 * class is created while settings are registered.
 */
export function defineConnectionStatusApp(): any {
  const { ApplicationV2, HandlebarsApplicationMixin } = (foundry as any).applications.api;

  async function run(app: any, action: () => Promise<void> | void): Promise<void> {
    try {
      await action();
    } catch (error) {
      ui.notifications?.warn(error instanceof Error ? error.message : String(error));
    }
    if (app.rendered) await app.render();
  }

  return class ConnectionStatusApp extends HandlebarsApplicationMixin(ApplicationV2) {
    private statusHook: number | null = null;

    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-connection-status`,
      classes: ['mcp-status-window'],
      tag: 'div',
      window: {
        title: 'Foundry MCP Bridge — Connection Status',
        icon: 'fas fa-plug',
        resizable: false,
      },
      position: { width: 520, height: 'auto' },
      actions: {
        refresh(this: any) {
          return run(this, () => undefined);
        },
        connect(this: any) {
          return run(this, () => bridge().start());
        },
        disconnect(this: any) {
          return run(this, () => bridge().stop());
        },
        makeActive(this: any) {
          return run(this, () => {
            bridge().requestSelectWorld();
            ui.notifications?.info('Asked the MCP server to make this world the active one.');
          });
        },
        copy(this: any) {
          return run(this, async () => {
            await navigator.clipboard.writeText(formatDiagnostics(bridge().getStatusViewModel()));
            ui.notifications?.info('Connection details copied to the clipboard.');
          });
        },
      },
    };

    static PARTS = {
      body: { template: `modules/${MODULE_ID}/templates/connection-status.html` },
    };

    async _prepareContext(): Promise<any> {
      const vm = bridge().getStatusViewModel();
      return { ...vm, hasWorlds: vm.worlds.length > 0 };
    }

    /** Re-render whenever the connection or the server's status changes. */
    _onFirstRender(): void {
      if (this.statusHook === null) {
        this.statusHook = (Hooks as any).on(STATUS_CHANGED_HOOK, () => {
          if ((this as any).rendered) void (this as any).render();
        });
      }
    }

    _onClose(): void {
      if (this.statusHook !== null) {
        (Hooks as any).off(STATUS_CHANGED_HOOK, this.statusHook);
        this.statusHook = null;
      }
    }
  };
}
