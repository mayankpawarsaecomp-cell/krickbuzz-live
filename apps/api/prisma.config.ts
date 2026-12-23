// Configuration for the Prisma CLI (replaces the deprecated
// package.json#prisma section). Learn more: https://pris.ly/prisma-config
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PrismaConfig } from 'prisma';

export default {
  schema: path.join('prisma', 'schema.prisma'),

  migrations: {
    path: path.join('prisma', 'migrations'),
    async seed() {
      // Dynamic import so the command works whether run from the repo root
      // or from apps/api.
      const { seed } = await import(pathToFileURL(path.join('prisma', 'seed.ts')).href);
      await seed();
    },
  },
} satisfies PrismaConfig;
