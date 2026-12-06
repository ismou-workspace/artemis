import { createLogger, startHttpServer } from '@ismou-workspace/server-kit';
import { createArtemisApp } from './artemis.app';
import { loadArtemisConfig } from './artemis.config';
import { openArtemisDatabase } from './database/artemis-database';

const logger = createLogger({ name: 'artemis-api' });
const config = loadArtemisConfig();
const { database, close } = openArtemisDatabase(config);
const { app, stop } = createArtemisApp({ database, config, logger, background: true });

startHttpServer({
  app,
  port: config.port,
  name: 'artemis-api',
  logger,
  // Answers being written save what they wrote, and their streams end.
  onClosing: () => void stop(),
  onShutdown: close,
});
