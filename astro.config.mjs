import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import node from '@astrojs/node';
import { defineConfig, envField } from 'astro/config';
import { build as esbuild } from 'esbuild';

function getBuildTimeAllowedDomains() {
  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) return [];
  try {
    const parsed = new URL(siteUrl);
    return [
      {
        hostname: parsed.hostname,
        protocol: parsed.protocol.replace(':', ''),
        ...(parsed.port ? { port: parsed.port } : {}),
      },
    ];
  } catch {
    return [];
  }
}

function startupIntegration() {
  return {
    name: 'share-to-unlock-startup',
    hooks: {
      'astro:server:setup': async () => {
        const { runStartup } = await import('./src/lib/startup.ts');
        await runStartup({ skipBucketCheckInDev: process.env.SKIP_S3_STARTUP_CHECK === 'true' });
      },
      'astro:build:done': async ({ dir }) => {
        const serverDir = path.resolve(fileURLToPath(dir), '..', 'server');
        const entryPath = path.join(serverDir, 'entry.mjs');
        const startupOutPath = path.join(serverDir, 'startup.mjs');

        await esbuild({
          entryPoints: [path.resolve('src/lib/startup.ts')],
          outfile: startupOutPath,
          bundle: true,
          platform: 'node',
          format: 'esm',
          target: 'node22',
          packages: 'external',
        });

        if (fs.existsSync(entryPath)) {
          const original = fs.readFileSync(entryPath, 'utf8');
          const preamble = `import { runStartup } from './startup.mjs';\nawait runStartup();\n`;
          if (!original.includes('./startup.mjs')) {
            // Also ensure runtime SITE_URL is registered in app.manifest.allowedDomains
            // when the image is built without SITE_URL set at build time.
            const syncSnippet = `\nif (process.env.SITE_URL && typeof app !== 'undefined' && app?.manifest) {\n  try {\n    const u = new URL(process.env.SITE_URL);\n    const domain = { hostname: u.hostname, protocol: u.protocol.replace(':', ''), ...(u.port ? { port: u.port } : {}) };\n    const existing = app.manifest.allowedDomains || [];\n    if (!existing.some((d) => d.hostname === domain.hostname && d.protocol === domain.protocol && d.port === domain.port)) {\n      app.manifest.allowedDomains = [...existing, domain];\n    }\n  } catch {}\n}\n`;
            let patched = preamble + original;
            const createAppMatch = patched.match(/var app = createApp\([^)]*\);/);
            if (createAppMatch) {
              patched = patched.replace(
                createAppMatch[0],
                `${createAppMatch[0]}${syncSnippet}`
              );
            }
            fs.writeFileSync(entryPath, patched, 'utf8');
          }
        }
      },
    },
  };
}

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [startupIntegration()],
  devToolbar: { enabled: false },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
  security: {
    checkOrigin: true,
    allowedDomains: getBuildTimeAllowedDomains(),
  },
  session: {
    driver: {
      entrypoint: fileURLToPath(new URL('./src/lib/session-driver.mjs', import.meta.url)),
    },
    ttl: 60 * 60 * 24 * 30,
    cookie: {
      name: 'admin_session',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
    },
  },
  env: {
    schema: {
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      SITE_URL: envField.string({ context: 'server', access: 'public', optional: true }),
      S3_ENDPOINT: envField.string({ context: 'server', access: 'public', optional: true }),
      S3_ACCESS_KEY_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      S3_SECRET_ACCESS_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      S3_BUCKET_IMAGES: envField.string({ context: 'server', access: 'public', optional: true }),
      S3_BUCKET_FILES: envField.string({ context: 'server', access: 'public', optional: true }),
      DATA_DIR: envField.string({ context: 'server', access: 'public', optional: true }),
    },
  },
});
