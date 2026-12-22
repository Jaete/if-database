import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { zipStore } from '@/lib/zipStore';

// The built plugin is committed in `obsidian-plugin/release/` and traced into
// the server by `outputFileTracingIncludes` (next.config.ts).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FOLDER = 'if-database-avisos';

export async function GET() {
  const release = path.join(process.cwd(), 'obsidian-plugin', 'release');
  try {
    const [manifest, main] = await Promise.all([
      readFile(path.join(release, 'manifest.json')),
      readFile(path.join(release, 'main.js')),
    ]);
    const zip = zipStore([
      { name: `${FOLDER}/manifest.json`, data: manifest },
      { name: `${FOLDER}/main.js`, data: main },
    ]);
    return new Response(zip, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${FOLDER}.zip"`,
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error('[alerts] plugin download', (error as Error).name);
    return Response.json({ error: 'Plugin indisponível.' }, { status: 500 });
  }
}
