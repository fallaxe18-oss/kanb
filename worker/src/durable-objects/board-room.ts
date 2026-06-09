import { DurableObject } from 'cloudflare:workers';

interface Session {
  ws: WebSocket;
  userId: string;
  userName: string;
  joinedAt: number;
}

export class BoardRoom extends DurableObject {
  private sessions = new Map<string, Session>();
  private boardId = '';

  async fetch(request: Request) {
    const url = new URL(request.url);
    this.boardId = url.searchParams.get('boardId') || '';
    const userId = url.searchParams.get('userId') || crypto.randomUUID();
    const userName = url.searchParams.get('userName') || 'Anonymous';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);

    this.sessions.set(userId, { ws: server, userId, userName, joinedAt: Date.now() });

    server.send(JSON.stringify({
      type: 'connected',
      boardId: this.boardId,
      clients: Array.from(this.sessions.values()).map(s => ({ userId: s.userId, userName: s.userName })),
    }));

    this.broadcast({
      type: 'presence',
      userId,
      userName,
      action: 'join',
      clients: Array.from(this.sessions.values()).map(s => ({ userId: s.userId, userName: s.userName })),
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string) {
    let msg: any;
    try { msg = JSON.parse(message); } catch { return; }

    const sender = Array.from(this.sessions.values()).find(s => s.ws === ws);
    if (!sender) return;

    const { type, ...data } = msg;

    switch (type) {
      case 'card:moved':
      case 'card:updated':
      case 'card:created':
      case 'card:deleted':
      case 'list:created':
      case 'list:updated':
      case 'list:deleted':
        this.broadcast({ type, userId: sender.userId, userName: sender.userName, ...data }, ws);
        break;
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong' }));
        break;
    }
  }

  async webSocketClose(ws: WebSocket) {
    let disconnected = '';
    for (const [userId, session] of this.sessions) {
      if (session.ws === ws) {
        disconnected = userId;
        this.sessions.delete(userId);
        break;
      }
    }
    this.broadcast({
      type: 'presence',
      userId: disconnected,
      action: 'leave',
      clients: Array.from(this.sessions.values()).map(s => ({ userId: s.userId, userName: s.userName })),
    });
  }

  async webSocketError(ws: WebSocket, error: unknown) {
    console.error('[BoardRoom] WS error:', error);
  }

  private broadcast(msg: unknown, exclude?: WebSocket) {
    const payload = JSON.stringify(msg);
    for (const [, session] of this.sessions) {
      if (session.ws !== exclude) {
        try { session.ws.send(payload); } catch { this.sessions.delete(session.userId); }
      }
    }
  }
}
