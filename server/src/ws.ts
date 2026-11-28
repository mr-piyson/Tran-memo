export const WS_BEARER_SUBPROTOCOL_PREFIX = 'bearer.';

/**
 * Notification event types. `sync:changed` is reserved for the future worker
 * and is intentionally not emitted during Phase 1.
 */
export const SERVER_EVENTS = {
  SYNC_CHANGED: 'sync:changed',
} as const;

export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];

export interface SocketLike {
  send(data: string): unknown;
  ping(data?: string): unknown;
  terminate(): unknown;
}

export function parseBearerToken(value: string | undefined | null): string | null {
  if (typeof value !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(value.trim());
  return match?.[1] ?? null;
}

function splitSubprotocols(value: string | undefined | null): string[] {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** Returns the bearer subprotocol to echo back to the client, if present. */
export function selectBearerSubprotocol(
  value: string | undefined | null,
): string | null {
  return (
    splitSubprotocols(value).find((entry) =>
      entry.toLowerCase().startsWith(WS_BEARER_SUBPROTOCOL_PREFIX),
    ) ?? null
  );
}

function tokenFromSubprotocol(value: string | undefined | null): string | null {
  const protocol = selectBearerSubprotocol(value);
  if (protocol === null) return null;
  const token = protocol.slice(WS_BEARER_SUBPROTOCOL_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

/** Subprotocol is preferred; Authorization is accepted as a fallback. */
export function parseWsCredentials(
  subprotocolHeader: string | string[] | undefined | null,
  authorizationHeader?: string | undefined | null,
): string | null {
  const values = Array.isArray(subprotocolHeader)
    ? subprotocolHeader
    : [subprotocolHeader];
  for (const value of values) {
    const token = tokenFromSubprotocol(value);
    if (token !== null) return token;
  }
  return parseBearerToken(authorizationHeader);
}

class NotificationBus {
  private readonly socketsByUser = new Map<string, Set<SocketLike>>();
  private readonly alive = new WeakMap<SocketLike, boolean>();

  add(userId: string, socket: SocketLike): void {
    let sockets = this.socketsByUser.get(userId);
    if (sockets === undefined) {
      sockets = new Set<SocketLike>();
      this.socketsByUser.set(userId, sockets);
    }
    sockets.add(socket);
    this.alive.set(socket, true);
  }

  remove(userId: string, socket: SocketLike): void {
    const sockets = this.socketsByUser.get(userId);
    if (sockets === undefined) return;
    sockets.delete(socket);
    this.alive.delete(socket);
    if (sockets.size === 0) this.socketsByUser.delete(userId);
  }

  markAlive(socket: SocketLike): void {
    this.alive.set(socket, true);
  }

  heartbeat(): void {
    for (const [userId, sockets] of [...this.socketsByUser]) {
      for (const socket of [...sockets]) {
        if (this.alive.get(socket) !== true) {
          this.remove(userId, socket);
          socket.terminate();
          continue;
        }
        this.alive.set(socket, false);
        try {
          socket.ping();
        } catch {
          this.remove(userId, socket);
          socket.terminate();
        }
      }
    }
  }

  publish(userId: string, event: string, data: unknown): number {
    const sockets = this.socketsByUser.get(userId);
    if (sockets === undefined) return 0;
    const message = JSON.stringify({ event, data });
    let delivered = 0;
    for (const socket of [...sockets]) {
      try {
        socket.send(message);
        delivered += 1;
      } catch {
        this.remove(userId, socket);
        socket.terminate();
      }
    }
    return delivered;
  }

  socketCount(userId?: string): number {
    if (userId !== undefined) return this.socketsByUser.get(userId)?.size ?? 0;
    let total = 0;
    for (const sockets of this.socketsByUser.values()) total += sockets.size;
    return total;
  }
}

export const notificationBus = new NotificationBus();

/** Single notification bus entry point for future server features. */
export function publish(userId: string, event: string, data: unknown): number {
  return notificationBus.publish(userId, event, data);
}

export const HEARTBEAT_INTERVAL_MS = 30_000;

export function startHeartbeat(intervalMs = HEARTBEAT_INTERVAL_MS): ReturnType<typeof setInterval> {
  return setInterval(() => notificationBus.heartbeat(), intervalMs);
}
