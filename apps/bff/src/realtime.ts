import { Server } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { accountForToken } from './accounts.ts';

let socketServer: Server | undefined;

export function allowedWebOrigin(origin: string) {
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) || origin === process.env.WEB_ORIGIN;
}

export function attachRealtime(server: HttpServer) {
  socketServer = new Server(server, {
    transports: ['websocket'],
    allowRequest: (request, callback) => callback(null, !request.headers.origin || allowedWebOrigin(request.headers.origin)),
  });
  socketServer.use((socket, next) => {
    try {
      const { id, session } = accountForToken(socket.handshake.auth.token);
      socket.data.account = id;
      socket.data.session = session;
      next();
    } catch { next(new Error('Sign in to receive trip updates.')); }
  });
  socketServer.on('connection', (socket) => { void socket.join('account:' + socket.data.account); });
}

export function notifyAccounts(...ids: string[]) {
  socketServer?.to([...new Set(ids)].map((id) => 'account:' + id)).emit('trip:updated');
}

export function disconnectAccount(id: string, keepSession?: string) {
  if (!socketServer) return;
  const namespace = socketServer.sockets;
  for (const socketId of namespace.adapter.rooms.get('account:' + id) ?? []) {
    const socket = namespace.sockets.get(socketId);
    if (socket && (!keepSession || socket.data.session !== keepSession)) socket.disconnect(true);
  }
}

