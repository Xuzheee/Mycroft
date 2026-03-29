import { WebSocketServer } from 'ws';
import { URL } from 'node:url';

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function toCaseKey(caseId) {
  return String(caseId);
}

export class ProgressHub {
  constructor() {
    this.wss = null;
    this.subscribersByCase = new Map();
    this.subscriptionsBySocket = new Map();
    this.lastProgressByCase = new Map();
  }

  attach(httpServer) {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws/cases'
    });

    this.wss.on('connection', (socket, request) => {
      const reqUrl = new URL(request.url || '/ws/cases', `http://${request.headers.host || 'localhost'}`);
      const caseId = reqUrl.searchParams.get('caseId');

      this.send(socket, {
        type: 'connected',
        message: 'progress websocket connected',
        ts: Date.now()
      });

      if (caseId) {
        this.subscribe(socket, caseId);
      }

      socket.on('message', (buffer) => {
        const text = String(buffer || '');
        const message = safeJsonParse(text);

        if (!message) {
          return;
        }

        if (message.type === 'subscribe' && message.caseId !== undefined && message.caseId !== null) {
          this.subscribe(socket, message.caseId);
          return;
        }

        if (message.type === 'unsubscribe' && message.caseId !== undefined && message.caseId !== null) {
          this.unsubscribe(socket, message.caseId);
          return;
        }

        if (message.type === 'ping') {
          this.send(socket, { type: 'pong', ts: Date.now() });
        }
      });

      socket.on('close', () => {
        this.unsubscribeAll(socket);
      });

      socket.on('error', () => {
        this.unsubscribeAll(socket);
      });
    });
  }

  subscribe(socket, caseId) {
    const key = toCaseKey(caseId);

    if (!this.subscribersByCase.has(key)) {
      this.subscribersByCase.set(key, new Set());
    }

    this.subscribersByCase.get(key).add(socket);

    if (!this.subscriptionsBySocket.has(socket)) {
      this.subscriptionsBySocket.set(socket, new Set());
    }

    this.subscriptionsBySocket.get(socket).add(key);

    this.send(socket, {
      type: 'subscribed',
      caseId: key,
      ts: Date.now()
    });

    const snapshot = this.lastProgressByCase.get(key);
    if (snapshot) {
      this.send(socket, {
        type: 'progress',
        ...snapshot
      });
    }
  }

  unsubscribe(socket, caseId) {
    const key = toCaseKey(caseId);

    const caseSet = this.subscribersByCase.get(key);
    if (caseSet) {
      caseSet.delete(socket);
      if (caseSet.size === 0) {
        this.subscribersByCase.delete(key);
      }
    }

    const socketSet = this.subscriptionsBySocket.get(socket);
    if (socketSet) {
      socketSet.delete(key);
      if (socketSet.size === 0) {
        this.subscriptionsBySocket.delete(socket);
      }
    }
  }

  unsubscribeAll(socket) {
    const socketSet = this.subscriptionsBySocket.get(socket);
    if (!socketSet) {
      return;
    }

    for (const key of socketSet) {
      const caseSet = this.subscribersByCase.get(key);
      if (caseSet) {
        caseSet.delete(socket);
        if (caseSet.size === 0) {
          this.subscribersByCase.delete(key);
        }
      }
    }

    this.subscriptionsBySocket.delete(socket);
  }

  push(caseId, payload) {
    const key = toCaseKey(caseId);
    const normalized = {
      caseId: Number(caseId),
      stage: payload?.stage || 'unknown',
      progress: Number(payload?.progress ?? 0),
      message: payload?.message || '',
      ts: Date.now()
    };

    this.lastProgressByCase.set(key, normalized);

    const subscribers = this.subscribersByCase.get(key);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    for (const socket of subscribers) {
      this.send(socket, {
        type: 'progress',
        ...normalized
      });
    }
  }

  getLast(caseId) {
    return this.lastProgressByCase.get(toCaseKey(caseId)) || null;
  }

  send(socket, payload) {
    if (!socket || socket.readyState !== 1) {
      return;
    }

    try {
      socket.send(JSON.stringify(payload));
    } catch {
      // ignore send failures
    }
  }
}

export function createProgressHub(httpServer) {
  const hub = new ProgressHub();
  hub.attach(httpServer);
  return hub;
}

