# ClipNowTool for AI assistants (MCP)

Connect Claude or another AI assistant that supports [MCP](https://modelcontextprotocol.io) to the ClipNowTool app on your computer. Then you can ask things like:

> Cut 5:48 to 6:36 of this video of mine and make it vertical.

> Here are four moments from my stream. Put them in the ClipNowTool queue, but let me review them first.

## Install

You need the [ClipNowTool app](https://clipnowtool.com) (version 1.6 or newer) on Windows or Linux. Open it once before you start.

**Claude Desktop:** download [ClipNowTool.mcpb](https://github.com/antonioassub-del/clipnow/raw/main/mcp/ClipNowTool.mcpb), open it and confirm the install.

**Claude Code:** with [Node.js](https://nodejs.org) 18 or newer, download [server.js](https://github.com/antonioassub-del/clipnow/raw/main/mcp/server.js) and run:

```bash
claude mcp add clipnowtool -- node /path/to/server.js
```

**Other apps** use a config like this:

```json
{
  "mcpServers": {
    "clipnowtool": { "command": "node", "args": ["C:\\path\\to\\server.js"] }
  }
}
```

## Tools

| Tool | What it does |
|---|---|
| `open_app` | Opens ClipNowTool |
| `app_status` | Shows the queue, the progress, your plan and the last clips |
| `add_clips` | Adds parts of videos to the queue, with quality, format (original, vertical or square) and cut type |
| `wait_for_clips` | Waits until the clips are ready |

## Good to know

- Clips are saved in the folder selected in the app.
- The limits are the same as in the app: 5 clips in the queue on the free plan, 30 on Pro.
- The connector has no dependencies, asks for no password or key, and only talks to the app on your own computer.
- Only use videos that you own or have permission to use, and follow the rules of each site.

© 2026 Antonio Assub. All rights reserved. [License](https://github.com/antonioassub-del/clipnow/blob/main/LICENSE.md)
