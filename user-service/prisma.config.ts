import { defineConfig } from 'prisma/config';
import { config } from './src/config/config.ts';

if (!config.database.directUrl) {
  throw new Error('DIRECT_URL must be configured for Prisma CLI commands');
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: config.database.directUrl,
  },
});
