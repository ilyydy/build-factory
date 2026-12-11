import { buildClash } from './clash';
import { writeArtifact } from './common';
import { fetchJohnshallProfiles } from './johnshall';
import { buildServiceRules, type Client } from './service-rules';
import { buildShadowrocket } from './shadowrocket';

async function build() {
  const client: string | undefined = process.argv[2];
  if (client !== undefined && client !== 'clash' && client !== 'shadowrocket') {
    throw new Error(`Unknown build target: ${client}`);
  }

  const clients: Client[] = client === undefined ? ['clash', 'shadowrocket'] : [client];
  const [serviceRules, profiles] = await Promise.all([
    buildServiceRules(clients),
    fetchJohnshallProfiles(),
  ]);
  const outputs = await Promise.all(clients.map(target =>
    target === 'clash' ? buildClash(profiles) : buildShadowrocket(profiles),
  ));
  for (const artifacts of [serviceRules, ...outputs]) {
    for (const [file, content] of artifacts) {
      writeArtifact(file, content);
    }
  }
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
