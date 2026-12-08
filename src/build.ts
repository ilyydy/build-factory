import { buildClash } from './clash';
import { writeArtifact } from './common';
import { buildServiceRules, type Client } from './service-rules';
import { buildShadowrocket } from './shadowrocket';

async function build() {
  const client: string | undefined = process.argv[2];
  if (client !== undefined && client !== 'clash' && client !== 'shadowrocket') {
    throw new Error(`Unknown build target: ${client}`);
  }

  const clients: Client[] = client === undefined ? ['clash', 'shadowrocket'] : [client];
  const outputs = await Promise.all([
    buildServiceRules(clients),
    ...clients.map(target => target === 'clash' ? buildClash() : buildShadowrocket()),
  ]);
  for (const artifacts of outputs) {
    for (const [file, content] of artifacts) {
      writeArtifact(file, content);
    }
  }
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
