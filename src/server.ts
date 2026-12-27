import os from 'node:os';
import path from 'node:path';
import indexHtml from '../index.html';
import { packSfxBundle, stripId3Tags, type SfxBundleInput } from './audio/sfxBundle';
import { getSfxVariantFilenames, SFX_ASSET_IDS } from './audio/sfxCatalog';

const publicDir = path.resolve(import.meta.dir, '../public');
const sfxDir = path.resolve(import.meta.dir, '../resources/sfx');
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? '0.0.0.0';
const mdnsAlias = process.env.MDNS_HOST ?? 'bridge-gym.local';

function getLanIpv4(): string | null {
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return null;
}

function getBonjourHost(): string {
  const shortHost = os.hostname().split('.')[0] || 'localhost';
  return `${shortHost}.local`;
}

async function handleSfxBundleRequest(): Promise<Response> {
  const fileNames = SFX_ASSET_IDS.flatMap(getSfxVariantFilenames);
  const inputs: SfxBundleInput[] = [];
  for (const fileName of fileNames) {
    const file = Bun.file(path.join(sfxDir, fileName));
    if (!(await file.exists())) continue;
    const raw = new Uint8Array(await file.arrayBuffer());
    inputs.push({ file: fileName, bytes: stripId3Tags(raw) });
  }
  const packed = packSfxBundle(inputs);
  return new Response(new Uint8Array(packed), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store',
    },
  });
}

const server = Bun.serve({
  hostname,
  port,
  routes: {
    '/': indexHtml,
    '/assets/sfx-bundle.bin': () => handleSfxBundleRequest(),
    '/assets/*': async (req) => {
      const url = new URL(req.url);
      const relPath = url.pathname.replace(/^\/+/, '');
      const fullPath = path.resolve(publicDir, relPath);
      if (!fullPath.startsWith(publicDir + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      const file = Bun.file(fullPath);
      if (!(await file.exists())) {
        return new Response('Not Found', { status: 404 });
      }
      const headers: Record<string, string> = {
        'Cache-Control': 'no-cache',
      };
      if (fullPath.endsWith('.glb')) {
        headers['Content-Type'] = 'model/gltf-binary';
      } else if (fullPath.endsWith('.bin')) {
        headers['Content-Type'] = 'application/octet-stream';
      } else if (fullPath.endsWith('.mp3')) {
        headers['Content-Type'] = 'audio/mpeg';
      }
      return new Response(await file.arrayBuffer(), { headers });
    },
  },
  development: {
    hmr: true,
    console: true,
  },
});

const lanIp = getLanIpv4();
const bonjourHost = getBonjourHost();

console.log(`Bridge Gym dev server running:`);
console.log(`  Local:   http://localhost:${server.port}/`);
console.log(`  Bonjour: http://${bonjourHost}:${server.port}/`);
if (lanIp) {
  console.log(`  LAN IP:  http://${lanIp}:${server.port}/`);
}

// On macOS, also advertise a dedicated Bonjour alias (e.g. http://bridge-gym.local:3000/)
const mdnsKey = '__bridgeGymMdnsProc' as const;
const g = globalThis as unknown as Record<string, { kill: () => void } | undefined>;
if (g[mdnsKey]) {
  try {
    g[mdnsKey]!.kill();
  } catch {
    // ignore
  }
  g[mdnsKey] = undefined;
}

if (process.platform === 'darwin' && lanIp && process.env.DISABLE_MDNS !== '1') {
  try {
    const mdns = Bun.spawn(
      ['dns-sd', '-P', 'Bridge Gym', '_http._tcp', 'local', String(server.port), mdnsAlias, lanIp],
      { stdout: 'ignore', stderr: 'ignore' },
    );
    g[mdnsKey] = mdns;
    const cleanup = (): void => {
      try {
        mdns.kill();
      } catch {
        // ignore
      }
    };
    process.on('exit', cleanup);
    process.on('SIGINT', () => {
      cleanup();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      cleanup();
      process.exit(0);
    });
    console.log(`  Alias:   http://${mdnsAlias}:${server.port}/`);
  } catch {
    // dns-sd unavailable; Bonjour host above still works
  }
}
