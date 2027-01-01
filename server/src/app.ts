import express, { type ErrorRequestHandler, type Express, type Request, type RequestHandler, type Response } from 'express';
import { lookOf } from '../../src/economy/prices';
import { VERSION_HEADER, type ApiError, type HealthReply, type KeepRequest, type LiveryRequest, type MissionRequest, type NicknameRequest, type PurchaseRequest, type SaleRequest, type ShipRequest } from '../../src/net/api';
import { SCHEMA_VERSION } from '../../src/net/schema';
import { Crews } from './crews';
import { Refusal, type Unchecked } from './errors';
import { Meter, seaOf } from './limits';
import type { Market } from './market';
import { Profiles } from './profiles';
import { Purse } from './purse';
import { Sea } from './sea';
import type { Services } from './services';
import { connectionsIn } from './survey';
import { Wardrobe } from './wardrobe';

/** Por quanto tempo a resposta de `/v1/health`, que não pede conta, serve a todos, em segundos. */
const HEALTH_AGE = 10;

const cors = (origins: readonly string[]): RequestHandler => (request, response, next) => {
  const { origin } = request.headers;
  response.vary('Origin');
  const known = origin !== undefined && origins.includes(origin);
  if (known) response.set('Access-Control-Allow-Origin', origin);
  if (request.method !== 'OPTIONS') return next();
  if (known) response.set({ 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': `Authorization, Content-Type, ${VERSION_HEADER}`, 'Access-Control-Max-Age': '86400' });
  response.status(known ? 204 : 403).end();
};

const answer: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) return next(error);
  // O corpo que não se lê chega com o estado dele, do próprio Express.
  const status = (error as { status?: number }).status ?? 500;
  const refusal = error instanceof Refusal ? error : new Refusal(status >= 400 && status < 500 ? 'invalid' : 'internal');
  if (refusal.code === 'internal') console.error(error);
  const { code, message, retryAfter } = refusal;
  if (retryAfter !== undefined) response.set('Retry-After', String(retryAfter));
  response.status(refusal.status).json({ error: { code, message, ...(retryAfter !== undefined && { retryAfter }) } } satisfies ApiError);
};

const bodyOf = <T>({ body }: Request): Unchecked<T> => (typeof body === 'object' && body !== null ? body : {});

/** A conta de quem pede, já conferida. */
const uidOf = (response: Response): string => response.locals.uid as string;

export function createApp(services: Services): Express {
  const { bank, vault, accounts, origins, versions, now } = services;
  const meter = new Meter(bank, now);
  const purse = new Purse(vault, now);
  const profiles = new Profiles(services, (uid) => crews.quit(uid));
  const crews = new Crews(bank, new Sea(bank, now, purse), profiles, meter, now, purse);
  const wardrobe = new Wardrobe(services, purse);
  /** O comércio traz o mapa do mundo, e só se carrega no primeiro pedido dele. */
  let trade: Promise<Market> | null = null;
  const market = (): Promise<Market> => (trade ??= import('./market').then((it) => new it.Market(services, purse)));
  const app = express();
  app.disable('x-powered-by');
  app.use(cors(origins));
  app.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  let health: { readonly at: number; readonly reply: Promise<HealthReply> } | null = null;
  app.get('/v1/health', async (_request, response) => {
    if (!health || now() >= health.at + HEALTH_AGE * 1000) {
      health = {
        at: now(),
        reply: bank.get('on').then((on): HealthReply => ({ sea: seaOf(connectionsIn(on)), version: SCHEMA_VERSION }), (error: unknown) => {
          if (error instanceof Refusal && error.code === 'sea-closed') return { sea: 'closed', version: SCHEMA_VERSION };
          health = null;
          throw error;
        }),
      };
    }
    const reply = await health.reply;
    response.set('Cache-Control', `public, max-age=${HEALTH_AGE}`).json(reply);
  });

  app.use('/v1', async (request, response, next) => {
    const [, token] = /^Bearer (.+)$/.exec(request.headers.authorization ?? '') ?? [];
    if (!token) throw new Refusal('signed-out');
    const uid = await accounts.verify(token);
    await meter.request(uid);
    response.locals.uid = uid;
    next();
  });
  app.use(express.json({ limit: '8kb' }));

  app.get('/v1/profile', async (_request, response) => {
    response.json(await profiles.read(uidOf(response)));
  });
  app.put('/v1/profile', async (request, response) => {
    response.json(await profiles.rename(uidOf(response), bodyOf<NicknameRequest>(request).nickname));
  });
  app.delete('/v1/profile', async (_request, response) => {
    await profiles.remove(uidOf(response));
    response.status(204).end();
  });
  app.post('/v1/profile/keep', async (request, response) => {
    response.json(await profiles.keep(uidOf(response), bodyOf<KeepRequest>(request).drop));
  });

  const versionOf = (request: Request): number => {
    const version = Number(request.get(VERSION_HEADER));
    if (!versions.includes(version)) throw new Refusal('outdated');
    return version;
  };
  app.post('/v1/crews', async (request, response) => {
    versionOf(request);
    response.json(await crews.create(uidOf(response), bodyOf<ShipRequest>(request).ship));
  });
  app.post('/v1/crews/:code/join', async (request, response) => {
    response.json(await crews.join(uidOf(response), request.params.code, versionOf(request)));
  });
  app.put('/v1/crews/:code/ship', async (request, response) => {
    versionOf(request);
    response.json(await crews.changeShip(uidOf(response), request.params.code, bodyOf<ShipRequest>(request).ship));
  });
  app.post('/v1/crews/:code/sail', async (request, response) => {
    response.json(await crews.sail(uidOf(response), request.params.code, versionOf(request)));
  });
  app.post('/v1/crews/:code/dock', async (request, response) => {
    response.json(await crews.dock(uidOf(response), request.params.code));
  });
  app.post('/v1/crews/:code/leave', async (request, response) => {
    await crews.leave(uidOf(response), request.params.code);
    response.status(204).end();
  });

  app.post('/v1/missions', async (request, response) => {
    versionOf(request);
    response.json(await (await market()).accept(uidOf(response), bodyOf<MissionRequest>(request)));
  });
  app.delete('/v1/missions/:id', async (request, response) => {
    versionOf(request);
    await (await market()).drop(uidOf(response), request.query.map, request.params.id);
    response.status(204).end();
  });
  app.post('/v1/sales', async (request, response) => {
    versionOf(request);
    response.json(await (await market()).sell(uidOf(response), bodyOf<SaleRequest>(request)));
  });
  app.post('/v1/purchases', async (request, response) => {
    versionOf(request);
    const body = bodyOf<PurchaseRequest>(request);
    const isLook = typeof body.item === 'string' && lookOf(body.item) !== null;
    response.json(await (isLook ? wardrobe.buy(uidOf(response), body) : (await market()).supply(uidOf(response), body)));
  });
  app.put('/v1/livery', async (request, response) => {
    versionOf(request);
    response.json(await wardrobe.wear(uidOf(response), bodyOf<LiveryRequest>(request)));
  });

  app.use(() => {
    throw new Refusal('not-found');
  });
  app.use(answer);
  return app;
}
