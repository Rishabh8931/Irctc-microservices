import { defineConfig } from 'prisma/config';
import { config } from './src/config/config.ts';

// Prisma 7 CLI config: migrations aur schema ka path batata hai aur CLI commands (migrate/studio) ke liye DIRECT_URL deta hai.
// Fallback URL isliye diya hai taaki agar .env me DIRECT_URL abhi empty ho tab bhi `prisma generate` bina error ke chal sake.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: config.database.directUrl ?? 'postgresql://localhost:5432/irctc_admin',
  },
});
