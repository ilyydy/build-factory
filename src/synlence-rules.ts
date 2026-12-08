import { fetchUpstream } from './common';

const rulesRoot = 'https://raw.githubusercontent.com/SynlenceLab/SynlenceRule/main/Rules';
const shadowrocketRoot = `${rulesRoot}/Shadowrocket/`;

export function isSynlenceRule(url: string) {
  return url.startsWith(shadowrocketRoot);
}

export async function fetchSynlenceFiles() {
  const { files, version } = await (await fetchUpstream(`${rulesRoot}/state.json`)).json() as {
    files: { path: string }[];
    version: number;
  };
  if (version !== 1 || !Array.isArray(files)) {
    throw new Error('Unsupported SynlenceRule file manifest');
  }
  return new Set(files.map(file => file.path));
}

export function synlenceProvider(url: string, files: ReadonlySet<string>) {
  const sourcePath = url.slice(rulesRoot.length + 1);
  const match = /^Shadowrocket\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\.list$/.exec(sourcePath);
  if (!match) throw new Error(`Unsupported upstream rule set: ${url}`);
  if (!files.has(sourcePath)) throw new Error(`SynlenceRule source is absent from the manifest: ${url}`);

  const [, directory, name] = match;
  const resolves = name === `${directory}_Resolve`;
  const file = resolves ? directory : name;
  const regularPath = `Clash/${directory}/${file}.yaml`;
  const noResolvePath = `Clash/${directory}/${file}_No_Resolve.yaml`;
  // SynlenceRule's Shadowrocket lists mark IP rows no-resolve. Its Clash
  // generator provides that equivalent variant for lists that contain IP rules.
  const path = !resolves && files.has(noResolvePath) ? noResolvePath : regularPath;
  if (!files.has(path)) throw new Error(`No SynlenceRule Clash counterpart for ${url}`);

  return {
    key: `synlence-${directory.toLowerCase()}-${name.toLowerCase()}`,
    url: `${rulesRoot}/${path}`,
  };
}
