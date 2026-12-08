import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const currentModuleDir = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(currentModuleDir, '..', 'dist');

export function writeArtifact(file: string, content: string) {
  const outputPath = path.join(distPath, file);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, content);
}

export async function fetchUpstream(url: string): Promise<Response> {
  const failures: unknown[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      failures.push(error);
      continue;
    }
    if (response.ok) return response;

    await response.body?.cancel();
    const error = new Error(`${url}: HTTP ${response.status}`);
    if (response.status < 500 && response.status !== 429) throw error;
    failures.push(error);
  }
  throw new AggregateError(failures, `Unable to load ${url}`);
}
