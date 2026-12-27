import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const registryUrl = 'https://liquidglass.onemorethink.dev/r/liquid-glass.json';

async function main() {
  const res = await fetch(registryUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch Liquid Glass registry: ${res.status} ${res.statusText}`);
  }
  const registry = await res.json();
  if (!Array.isArray(registry.files)) {
    throw new Error('Invalid registry payload: missing files array');
  }

  let count = 0;
  for (const file of registry.files) {
    const rel = String(file.path || '').replace(/^\/+/, '');
    if (!rel.startsWith('src/components/liquid-glass/')) {
      throw new Error(`Unexpected file path in registry: ${rel}`);
    }
    const outPath = path.join(frontendRoot, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, file.content, 'utf8');
    count += 1;
  }

  console.log(`Synced ${count} Liquid Glass files into src/components/liquid-glass/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
