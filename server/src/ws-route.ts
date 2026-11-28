import { Elysia } from 'elysia';
import { resolveSessionByToken } from './auth';
import { checkSyncHeaders, type HeaderBag } from './protocol';
import {
  notificationBus,
  parseWsCredentials,
  selectBearerSubprotocol,
} from './ws';

export const wsRoutes = new Elysia()
  .derive(({ headers, status: routeStatus }) => {
    const check = checkSyncHeaders(headers as HeaderBag);
    if (!check.ok) throw routeStatus(check.status, check.body);
    return {};
  })
  .derive(async ({ headers, request, set, status: routeStatus }) => {
    const subprotocolHeader = request.headers.get('sec-websocket-protocol');
    const token = parseWsCredentials(subprotocolHeader, headers.authorization);
    if (token === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });

    const session = await resolveSessionByToken(token);
    if (session === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });

    const selected = selectBearerSubprotocol(subprotocolHeader);
    if (selected !== null) set.headers['sec-websocket-protocol'] = selected;
    return { userId: session.userId };
  })
  .ws('/sync/ws', {
    open(ws) {
      notificationBus.add(ws.data.userId, ws);
    },
    pong(ws) {
      notificationBus.markAlive(ws);
    },
    close(ws) {
      notificationBus.remove(ws.data.userId, ws);
    },
  });
