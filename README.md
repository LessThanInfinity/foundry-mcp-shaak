# Foundry VTT MCP Bridge

> **This is a personal fork of [adambdooley/foundry-vtt-mcp](https://github.com/adambdooley/foundry-vtt-mcp) by Adam Dooley.**
> Almost everything here is his work: the MCP server, the Foundry module, and nearly all of the tools. This fork only adds a few extra tools on top, mostly for Pathfinder 2e prep (see [Fork additions](#fork-additions)). For the original project, its releases, and support, go to the [upstream repository](https://github.com/adambdooley/foundry-vtt-mcp).
>
> This fork tracks upstream and is not affiliated with or endorsed by the original author. Please report issues with the fork's own tools here, not upstream.

## Fork additions

| Tool                                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pf2e-create-shop`                  | [PF2e only] Creates a Loot actor in Merchant mode, stocked from the installed compendiums with named items and/or a random draw filtered by level, rarity, item type and traits.                                                                                                                                                                                                                                                                                                                                                                                    |
| `pull-documents` / `push-documents` | Save world Actors and Items (with their embedded items and effects) as JSON files to keep in git, then publish edits back. Push sends only changed fields, has a dry run, refuses to overwrite changes made in Foundry since the pull, and never deletes whole documents. New files can pull in compendium entries with `_compendium`.                                                                                                                                                                                                                              |
| `duplicate-actor`                   | Clone an actor into 1 to 50 named copies that keep their items, effects and module flags. Copies can go in nested folder paths (created as needed), get notes appended, and take system overrides. Needs Allow Write Operations.                                                                                                                                                                                                                                                                                                                                    |
| `manage-flags`                      | Read, set or unset another module's flags on any document (actor, item, scene, journal, ...) by UUID, so Claude can inspect and configure modules that keep per-document data. Writes need Allow Write Operations; the `core` scope is refused.                                                                                                                                                                                                                                                                                                                     |
| `manage-module-settings`            | List, read or write a module's registered settings (for example world-wide presets). Writes need Allow Write Operations; the `core` namespace is refused.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `apply-cut-in-template`             | Bulk-add a Cinematic Cut-ins crit animation to many actors: each gets an active configuration (own portrait, name text, hidden sub text, 2.5 s, crit SFX) plus an `onCrit` trigger for PF2e critical-success attacks, with the theme colour picked from the portrait. `colorStyle` chooses how: `prominent` (the biggest colour, pushed bright; default), `natural` (calmer) or `highlight` (the brightest accent). Target all characters and NPCs or a folder. Dry run by default; skips actors that already have cut-in data. Writes need Allow Write Operations. |
| `list-foundry-worlds`               | List every Foundry world connected to the MCP server and which one is active (the one all other tools talk to). Use it when two worlds are open, for example a hosted world and a local copy.                                                                                                                                                                                                                                                                                                                                                                       |
| `select-foundry-world`              | Switch which connected world the other tools talk to, by world title, world id, connection id or a fragment of its address (such as `localhost`). The first world to connect stays active until you switch, and your choice is remembered across page reloads and server restarts.                                                                                                                                                                                                                                                                                  |

#### Apply a crit cut-in by hand (macro)

`packages/foundry-module/macros/apply-cut-in.js` does the same thing for one actor, with its settings as constants at
the top. In Foundry, create a macro of type **Script**, paste the file in, edit the settings, and run it as a GM.

```js
const ACTOR = ''; // actor id, "Actor.xxxx" UUID or exact name; '' = the selected token's actor
const STYLE = 'prominent'; // 'prominent' | 'natural' | 'highlight'
const COLOR = ''; // force a colour such as '#f5980c'; '' = pick from the portrait
const OVERWRITE = true; // false = leave actors that already have cut-in data alone
const PREVIEW_ONLY = false; // true = just report the colour each style would pick
const DURATION = 2.5;
const SFX = 'upload/Sounds/persona_5_crit_sound.mp3';
```

It needs Cinematic Cut-ins active and **Allow Write Operations** on in the bridge's settings (not needed for
`PREVIEW_ONLY`).

To install this fork's Foundry module, use the manifest URL `https://github.com/LessThanInfinity/foundry-mcp-shaak/releases/latest/download/module.json`. It uses the same module ID as upstream (`foundry-mcp-bridge`), so it replaces the upstream module rather than running alongside it. Releases are cut by pushing a `shaak-v<version>` tag (for example `shaak-v0.8.5-shaak.1`).

The rest of this README is upstream's documentation.

Connect Foundry VTT to Claude Desktop for AI-powered campaign management through the Model Context Protocol (MCP). It currently supports Dungeons and Dragons Fifth Edition, Pathfinder Second Edition, Das Schwarze Augen Fifth Edition, Cosmere RPG System, Warhammer Fantasy Roleplay 4th Edition, & Mongoose Traveller 2nd Edition. The majority of MCP tools are system agnostic or have features that are aware of the system it is working with, excluding some DSA 5 specific tools.

## Overview

The Foundry MCP Bridge enables natural AI conversations with your Foundry VTT game data:

- **Quest Creation**: [Create quests from prompts that incorporate what exists in your world and journals](https://www.youtube.com/watch?v=NqyB_z2AKME)
- **Character Management**: Query character stats, abilities, and information
- **Compendium Search**: Find items, spells, and creatures using natural language
- **Content Creation**: Generate actors, NPCs, and quest journals from simple prompts
- **Scene Information**: Access current scene data and world details
- **Dice Coordination**: Interactive roll requests with player targeting
- **Campaign Management**: Multi-part quest and campaign tracking
- **Map Generation**: Create maps from prompts and automatically upload them into scenes in Foundry VTT using the optional ComfyUI component

## Installation

### Prerequisites

- **Foundry VTT v13 or v14**
- **Claude Desktop** with MCP support
- **Windows** (for automated installer) or **Node.js 18+** for manual installation

### Option 1: Windows Installer

[Video guide for Windows Installer](https://youtu.be/Se04A21wrbE)

1. Download the latest `FoundryMCPServer-Setup-vx.x.x.exe` from [Releases](https://github.com/adambdooley/foundry-vtt-mcp/releases)
2. Run the installer - it will:
   - Install the MCP server with bundled Node.js runtime
   - Configure the Claude Desktop MCP server settings
   - Optionally install the Foundry module and ComfyUI Map Generation to your VTT installation
   - Choose Cuda version for your GPU type during install
3. Restart Claude Desktop
4. Enable "Foundry MCP Bridge" in your Foundry Module Management

### Option 2: Mac Installer

1.  Download the latest `FoundryMCPServer-vx.x.x.dmg` from [Releases](https://github.com/adambdooley/foundry-vtt-mcp/releases)
2.  Run the package installer inside the dmg - it will:
    - Open DMG and double-click the PKG installer
    - Configure the Claude Desktop MCP server settings
    - Optionally install the Foundry module and ComfyUI Map Generation to your Foundry VTT installation
3.  Restart Claude Desktop
4.  Enable "Foundry MCP Bridge" in your Foundry Module Management

### Option 3: Manual Installation

#### Install the Foundry Module

1. Open Foundry VTT (v13 or v14)
2. Select install module in the Foundry Add-ons menu
3. At the bottom of the window, add the Manifest URL as: https://github.com/adambdooley/foundry-vtt-mcp/blob/master/packages/foundry-module/module.json and click install
4. Enable "Foundry MCP Bridge" in Module Management
   - **Do not change the module ID or folder name.** The MCP backend and the Claude integration both expect the module to live in a directory called `foundry-mcp-bridge`. Renaming the ID in `module.json` breaks socket routing and stops Claude from seeing the backend.

#### Install the MCP Server

```bash
# Clone repository
git clone https://github.com/adambdooley/foundry-vtt-mcp.git
cd foundry-vtt-mcp

# Install dependencies and build
npm install
npm run build

```

#### Configure Claude Desktop

Add a `foundry-mcp` entry to the `mcpServers` section of your Claude Desktop configuration file (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "foundry-mcp": {
      "command": "node",
      "args": ["path/to/foundry-vtt-mcp/packages/mcp-server/dist/index.js"]
    }
  }
}
```

If the file already has content, add the `foundry-mcp` entry inside the existing `mcpServers` object (create `mcpServers` if it isn't there) rather than pasting the whole block above. A second top-level `{ }` makes the file invalid JSON, and Claude Desktop will fail to load it with a "non-whitespace character" error.

No environment variables are needed for a standard setup. `FOUNDRY_PORT` sets the port the MCP server listens on for the Foundry module, and defaults to `31415`. It is not Foundry's own port (such as `30000`), and the module always connects on `31415`, so leave it unset.

Starting Claude Desktop will start the MCP Server.

> **Windows Store / MSIX installs:** If you installed Claude Desktop from the Microsoft Store, it reads its config from a virtualised path, not `%APPDATA%\Claude\`. Edit `claude_desktop_config.json` here instead:
> `%LOCALAPPDATA%\Packages\<...Claude...>\LocalCache\Roaming\Claude\claude_desktop_config.json`
> The automated Windows installer (v0.8.1+) writes to both locations for you. Note that a major Claude Desktop update can reset this container — if your tools disappear after an update, re-run the installer or re-add the `mcpServers` block at that path.

### Getting Started

1. Start Foundry VTT and load your world
2. Open Claude Desktop
3. Chat with Claude about your currently loaded Foundry World

## Example Usage

Once connected, ask Claude Desktop:

- _"Show me my character Clark's stats"_
- _"Find all CR 12 humanoid creatures for an encounter"_
- _"Create a quest about investigating missing villagers"_
- _"Roll a stealth check for Tulkas"_
- _"What's in the current Foundry scene?"_
- _"Create me a small map of a Riverside Cottage in Foundry"_

## Features

- **50 MCP Tools** that allow Claude to interact with Foundry
- **D&D 5e NPC Creation Suite**: Build complete NPCs from prompts — stat block, attacks, saves, auras, and spellcasting
- **Mongoose Traveller 2e (mgt2e) Support**: Full actor lifecycle — create/update/delete travellers, NPCs, creatures, and spacecraft with skill shorthand normalisation; creature compendium index with characteristic DMs; weapon-trait enum reference
- **WFRP4e Support**: Character reading plus editing — update characteristics, wounds, skills and careers, and add or remove items on existing actors
- **Generic Actor CRUD**: `manage-actors` creates, updates, and deletes actors of any type on any system; also updates and deletes embedded items
- **Character Management**: Access stats, abilities, inventory, and detailed entity information
- **Token Manipulation**: Move, update, delete tokens and manage status conditions
- **Enhanced Compendium Search**: Instant filtering by CR, type, abilities, and more
- **Content Creation**: Generate actors, NPCs, and quest journals (with optional folder organisation)
- **World Item Management**: Create, list, and update world-level Items; attach items directly to actors
- **Campaign Management**: Multi-part quest tracking with progress dashboards
- **Interactive Dice System**: Send different dice roll requests to players from Claude
- **Actor Ownership**: Manage player permissions for characters and tokens
- **GM-Only**: MCP Bridge only connects to Game Master users
- **Map Generation**: A portable ComfyUI backend that generates battlemaps from prompts
- **Remote Connections**: WebRTC connections initiated through browser (Tested with Google Chrome) to MCP server and ComfyUI
- **Windows and Mac Installers** Automated installation of Foundry MCP Server for Claude Dekstop, Foundry MCP Bridge Foundry VTT Module, and ComfyUI backend with dependencies

## MCP Tools

- **1** get-world-info
- **2** list-scenes
- **3** get-current-scene
- **4** get-available-conditions
- **5** list-compendium-packs
- **6** list-characters
- **7** get-character
- **8** search-character-items
- **9** get-character-entity
- **10** get-token-details
- **11** toggle-token-condition (add / remove)
- **12** update-token
- **13** delete-tokens
- **14** search-compendium
- **15** get-compendium-item
- **16** get-compendium-entry-full
- **17** list-creatures-by-criteria
- **18** list-journals
- **19** create-quest-journal
- **20** update-quest-journal
- **21** search-journals
- **22** replace-journal-page
- **23** link-quest-to-npc
- **24** list-actor-ownership
- **25** assign-actor-ownership
- **26** remove-actor-ownership
- **27** move-token
- **28** use-item
- **29** request-player-rolls
- **30** generate-map
- **31** check-map-status
- **32** cancel-map-job
- **33** switch-scene
- **34** update-scene-music
- **35** manage-playlists (create / update / delete / describe — any system)
- **36** control-playlist (play / stop / cycle-mode / play-sound / stop-sound)
- **37** create-chat-message (speech bubble, chat-log line or whisper as an actor or token)
- **38** create-actor-from-compendium
- **39** list-dsa5-archetypes (DSA5 Only)
- **40** create-dsa5-character-from-archetype (DSA5 Only)
- **41** import-dsa5-actor-from-json (DSA5 Only)
- **42** create-campaign-dashboard
- **43** manage-world-items (create / list / get / update world items, add items to actor, describe system enum schema)
- **44** manage-effects (create / update / delete ActiveEffects on actors or their items)
- **45** dnd5e-create-npc (D&D 5e Only)
- **46** dnd5e-add-feature (D&D 5e Only)
- **47** dnd5e-add-features-from-compendium (D&D 5e Only)
- **48** manage-actors (create / update / delete / place actors; update / delete embedded items — any system)
- **49** wfrp4e-update-actor (WFRP4e Only)
- **50** wfrp4e-add-items (WFRP4e Only)

## Settings

<img width="964" height="803" alt="image" src="https://github.com/user-attachments/assets/bfd435d5-2df4-40a6-a79b-87e98121db3f" />

- **Enhanced Creature Index** Configure Enhanced Index button leads to Enhanced Creature Index sub-menu (Details below)
- **Map Generation Service Configuration** Configure Map Generation button leads to Map Generation Service sub-menu (Details below)
- **Enable MCP Bridge** This should be checked by default and the status should show as connected. It can be used to turn off the MCP Bridge connection within the game without the need to disable the add-on itself.
- **Connection Type** Can be set to Auto for automatic detection of connection type. Can also be set to force either WebRTC for Internet connections or Websocket for Local connections.
- **Websocket Server Host** IP Address of Claude Desktop MCP Server location. Only used for local network websocket connections. Remote Servers use WebRT. Defaults to localhost.
- **Allow Write Operations** This will prevent Claude from making any changes to world content and restrict it to reading only
- **Max Actors Per Request** This is a failsafe to stop a massive amount of actors being created from one single request. It does not limit the amount of characters being created by multiple requests
- **Show Connection Messages** This can turn off the banner messages for connections for Foundry MCP Bridge
- **Auto-Reconnect on Disconnect** Will automatically attempt to reconnect if the connection is lost
- **Connection Check Frequency** How often it will check connection status

### Enhanced Creature Index Sub-menu

<img width="497" height="604" alt="image" src="https://github.com/user-attachments/assets/bf1a6fdb-9bd5-4256-b922-d28cf65b1e7d" />

- **Rebuild Creature Index** This button will rebuild the creature index if there is an issue or it is out of sync with changes in your compendiums
- **Enable Enhanced Creature Index** This should be left on as Claude builds additional metadata in the world files to give it better searches
- **Auto-Rebuild Index on Pack Changes** Experimental feature that hasn't been fully tested yet

### Map Generation Service Sub-menu

<img width="489" height="779" alt="image" src="https://github.com/user-attachments/assets/a43d3a3d-266f-41c9-b40a-236d14cfcba9" />

- **Service Status** There are three buttons for Check Status, Start Service, and Stop Service. These buttons help monitor and control the connection from the Foundry MCP Bridge to the ComfyUI backend which is started by the Claude Desktop application.
- **Auto-start Map Generation Service** Controls whether ComfyUI service connection is automatically connected at startup of the Foundry world.
- **Generation Quality** Controls the quality of the maps generated by the SDXL checkpoints wiht ComfyUI. Low uses 8 steps of generation, Medium uses 20 steps of generation, and High uses 35 steps. The D&D Battlemaps SDXL Upscale v1.0 Checkpoint used in this image generation recommends using 35 steps but on low end GPUs or GPUs with out CUDA, this generation will take several minutes. These options can give you a trade off to have maps generated faster at the expense of quality.

## Architecture

```
Claude Desktop ↔ MCP Protocol ↔ MCP Server ↔ WebSocket ↔ Foundry Module ↔ Foundry VTT
                                     ↓
                              ComfyUI Service
                              (AI Map Generation)
```

- **Foundry Module**: Provides secure data access within Foundry VTT
- **MCP Server**: External Node.js server handling Claude Desktop communication
- **Map Generation Service**: A headless ComfyUI backend that is spawned by Claude Desktop
- **No API Keys Required**: Uses your existing Claude Desktop subscription

## Security & Permissions

- **GM-Only Access**: All functionality restricted to Game Master users
- **Configurable Permissions**: Control what data Claude can access and modify
- **Session-Based Authentication**: Uses Foundry's built-in authentication system

## System Requirements

- **Foundry VTT**: Version 13
- **Claude Desktop**: Latest version with MCP support
- **Claude Pro/Max Plan**: Required to connect to MCP servers
- **Operating System**: Windows 10/11 (installer), or other OSes/manual Windows install with Node.js 18+ (manual)
- **GPU Requirements**: A GPU with at least 8GB of VRAM

## Schema Smoke Test

The MCP schema smoke test verifies that tool schemas load correctly and do not enforce overly strict `additionalProperties` defaults.

```bash
npm -w @foundry-mcp/server run build
npm run test:mcp:schema
```

## Support & Development

- **Issues**: Report bugs on [GitHub Issues](https://github.com/adambdooley/foundry-vtt-mcp/issues)
- **YouTube Channel**: [Subscribe for updates and tutorials](https://www.youtube.com/channel/UCVrSC-FzuAk5AgvfboJj0WA)
- **Documentation**: Built with TypeScript, comprehensive documentation included
- **License**: MIT License (Additional Third Party licenses are included for bundled components for the installers)
