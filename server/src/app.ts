import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors, { type CorsOptionsDelegate } from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { openapiDocument } from './docs/openapi';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter } from './middleware/rateLimit';
import { authRouter } from './modules/auth/auth.routes';
import { bookingsRouter } from './modules/bookings/bookings.routes';
import { slotsRouter } from './modules/bookings/slots.routes';
import { internalRouter } from './modules/internal/internal.routes';
import { providersRouter } from './modules/providers/providers.routes';

const corsOptionsDelegate: CorsOptionsDelegate = (req, callback) => {
  const rawOrigin = req.headers.origin;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const host = req.headers.host;
  const rawProto = req.headers['x-forwarded-proto'];
  const forwardedProto = (Array.isArray(rawProto) ? rawProto[0] : rawProto)?.split(',')[0]?.trim();
  const protocol = forwardedProto || 'http';
  const selfOrigin = host ? `${protocol}://${host}` : '';
  const allowed = !origin || origin === selfOrigin || env.corsOrigins.includes(origin);

  callback(null, {
    origin: allowed ? (origin ?? false) : false,
    credentials: true,
  });
};

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cors(corsOptionsDelegate));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      status: connected ? 'ok' : 'degraded',
      database: connected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/providers', slotsRouter);
  app.use('/api/v1/providers', providersRouter);
  app.use('/api/v1/bookings', bookingsRouter);
  if (env.CRON_SECRET) {
    app.use('/api/v1/internal/jobs', internalRouter);
  }

  app.get('/api/docs.json', (_req, res) => {
    res.status(200).json(openapiDocument);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openapiDocument, {
      customSiteTitle: 'ZeroClash API docs',
      swaggerOptions: { persistAuthorization: true },
      customCss:
        '.swagger-ui .topbar { display: none; } .swagger-ui { font-family: "Karla", system-ui, sans-serif; } .swagger-ui .info .title { font-family: "Bricolage Grotesque", system-ui, sans-serif; }',
    }),
  );

  // Unknown API routes always return JSON, never the SPA shell.
  app.use('/api', notFoundHandler);

  const webDist = path.resolve(__dirname, '../../web/dist');
  const webIndex = path.join(webDist, 'index.html');
  if (fs.existsSync(webIndex)) {
    app.use(
      express.static(webDist, {
        index: false,
        maxAge: env.isProduction ? '1h' : 0,
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(webIndex);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
