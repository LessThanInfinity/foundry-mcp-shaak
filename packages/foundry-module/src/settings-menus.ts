/**
 * Settings sub-menus (Enhanced Creature Index, Map Generation Service).
 *
 * Built on ApplicationV2 (Foundry v13+, no jQuery / FormApplication). Defined lazily because
 * the Application classes only exist once Foundry has loaded.
 */

import { MODULE_ID } from './constants.js';

function bridge(): any {
  return (globalThis as any).foundryMCPBridge;
}

function api(): { ApplicationV2: any; HandlebarsApplicationMixin: any } {
  return (foundry as any).applications.api;
}

export function defineEnhancedIndexMenu(): any {
  const { ApplicationV2, HandlebarsApplicationMixin } = api();

  return class EnhancedIndexMenu extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-enhanced-index-menu`,
      tag: 'form',
      window: { title: 'Enhanced Creature Index Settings', resizable: false },
      position: { width: 500, height: 'auto' },
      form: {
        closeOnSubmit: false,
        async handler(_event: Event, _form: HTMLFormElement, formData: any) {
          const data = formData.object as Record<string, unknown>;
          await game.settings.set(
            MODULE_ID,
            'enableEnhancedCreatureIndex',
            data.enableEnhancedCreatureIndex === true
          );
          await game.settings.set(MODULE_ID, 'autoRebuildIndex', data.autoRebuildIndex === true);
        },
      },
      actions: {
        rebuild() {
          const b = bridge();
          if (b?.dataAccess?.rebuildEnhancedCreatureIndex) {
            ui.notifications?.info('Rebuilding enhanced creature index...');
            b.dataAccess.rebuildEnhancedCreatureIndex();
          }
        },
      },
    };

    static PARTS = {
      body: { template: `modules/${MODULE_ID}/templates/enhanced-index-menu.html` },
    };

    _prepareContext(): any {
      return {
        enableEnhancedCreatureIndex: game.settings.get(MODULE_ID, 'enableEnhancedCreatureIndex'),
        autoRebuildIndex: game.settings.get(MODULE_ID, 'autoRebuildIndex'),
      };
    }
  };
}

const STATUS_TEXT: Record<string, string> = {
  running: 'Service Running',
  stopped: 'Service Stopped',
  starting: 'Service Starting...',
  error: 'Service Error',
  unknown: 'Status Unknown',
};

export function defineMapGenerationMenu(): any {
  const { ApplicationV2, HandlebarsApplicationMixin } = api();

  /** Runs a ComfyUI manager call and shows the resulting status in the panel. */
  async function runService(
    app: any,
    call: (manager: any) => Promise<any>,
    failure: string
  ): Promise<void> {
    const manager = bridge()?.comfyuiManager;
    if (!manager) return;
    try {
      app.updateStatusDisplay(await call(manager));
    } catch (error) {
      console.error(`${failure}:`, error);
      app.updateStatusDisplay({ status: 'error', message: failure });
    }
  }

  return class MapGenerationMenu extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-map-generation-menu`,
      tag: 'form',
      window: { title: 'Map Generation Service Settings', resizable: false },
      position: { width: 500, height: 'auto' },
      form: {
        closeOnSubmit: false,
        async handler(_event: Event, _form: HTMLFormElement, formData: any) {
          const data = formData.object as Record<string, unknown>;
          await game.settings.set(MODULE_ID, 'mapGenAutoStart', data.autoStartService === true);
          await game.settings.set(MODULE_ID, 'mapGenQuality', String(data.mapGenQuality));
          ui.notifications?.info('Map generation service settings saved successfully');
        },
      },
      actions: {
        checkStatus(this: any) {
          return runService(this, m => m.checkStatus(), 'Status check failed');
        },
        startService(this: any) {
          return runService(this, m => m.startService(), 'Service start failed');
        },
        stopService(this: any) {
          return runService(this, m => m.stopService(), 'Service stop failed');
        },
      },
    };

    static PARTS = {
      body: { template: `modules/${MODULE_ID}/templates/comfyui-settings.html` },
    };

    _prepareContext(): any {
      return {
        // Strict check: `|| true` here made the box show ticked even when the saved value was false.
        autoStartService: game.settings.get(MODULE_ID, 'mapGenAutoStart') === true,
        mapGenQuality: game.settings.get(MODULE_ID, 'mapGenQuality') || 'low',
        connectionStatus: bridge()?.comfyuiManager ? 'unknown' : 'stopped',
        connectionStatusText: 'Click "Check Status" to verify service',
      };
    }

    updateStatusDisplay(status: { status: string }): void {
      const root = (this as any).element as HTMLElement | undefined;
      const box = root?.querySelector<HTMLElement>('#connection-status');
      const text = root?.querySelector<HTMLElement>('#status-text');
      if (!box || !text) return;
      box.classList.remove('running', 'stopped', 'starting', 'error', 'unknown');
      box.classList.add(status.status);
      text.textContent = STATUS_TEXT[status.status] ?? 'Unknown';
    }
  };
}
