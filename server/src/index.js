import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { AshRoom } from './room.js';

const port = Number(process.env.PORT || 2567);
const server = new Server({ transport: new WebSocketTransport() });

// Rooms fill up to 50 players; joinOrCreate opens a new room when the current ones are full.
server.define('ashring', AshRoom);

await server.listen(port, '0.0.0.0');
console.log(`Ashring server listening on :${port}`);
