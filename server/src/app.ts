import express, { type ErrorRequestHandler, type Express, type Request, type RequestHandler, type Response } from 'express';
import type { ApiError, HealthReply, KeepRequest, NicknameRequest } from '../../src/net/api';
import { SCHEMA_VERSION } from '../../src/net/schema';
import { Refusal } from './errors';
import { Meter } from './limits';
import { Profiles } from './profiles';
import type { Services } from './services';

/** Por quanto tempo a resposta de `/v1/health`, que não pede conta, serve a todos, em segundos. */
const HEALTH_AGE = 10;

const cors = (origins: readonly string[]): RequestHandler => (request, response, next) => {
  const { origin } = request.headers;
  response.vary('Origin');
  const known = origin !== undefined && origins.includes(origin);
  if (known) response.set('Access-Control-Allow-Origin', origin);
  if (request.method !== 'OPTIONS') return next();
  if (known) response.set({ 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Game-Version', 'Access-Control-Max-Age': '86400' });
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

/** O corpo, com os campos ainda por conferir. */
const bodyOf = <T>({ body }: Request): { readonly [K in keyof T]?: unknown } => (typeof body === 'object' && body !== null ? body : {});

/** A conta de quem pede, já conferida. */
const uidOf = (response: Response): string => response.locals.uid as string;

export function createApp(services: Services): Express {
  const { bank, accounts, origins, now } = services;
  const profiles = new Profiles(services);
  const meter = new Meter(bank, now);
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
        reply: bank.get('slots', 'shallow=true').then((): HealthReply => ({ sea: 'open', version: SCHEMA_VERSION }), (error: unknown) => {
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

  app.use(() => {
    throw new Refusal('not-found');
  });
  app.use(answer);
  return app;
}
