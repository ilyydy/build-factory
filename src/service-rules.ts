import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { fetchUpstream } from './common';
import { defaultProxyLists, releaseRoot, services } from './proxy-config';

const repository = 'https://github.com/v2fly/domain-list-community';
const releaseApi = 'https://api.github.com/repos/v2fly/domain-list-community/releases';
const compiledFile = 'dlc.dat_plain.yml';
const licenseFile = 'v2fly-domain-list-community-LICENSE.txt';

export type Client = 'clash' | 'shadowrocket';

const output = {
  clash: { directory: 'clash-rules', extension: 'txt' },
  shadowrocket: { directory: 'shadowrocket-rules', extension: 'list' },
};

const ruleTypes = {
  domain: 'DOMAIN-SUFFIX',
  full: 'DOMAIN',
  keyword: 'DOMAIN-KEYWORD',
  regexp: 'DOMAIN-REGEX',
} as const;

type Rule = { type: keyof typeof ruleTypes; value: string };
type Release = {
  tag_name: string;
  target_commitish: string;
  assets: { name: string; digest: string }[];
};
type CompiledList = { name: string; length: number; rules: unknown[] };

function ruleFile(client: Client, list: string) {
  const { directory, extension } = output[client];
  return `${directory}/${list}.${extension}`;
}

export function serviceRuleUrl(client: Client, list: string) {
  return `${releaseRoot}/${ruleFile(client, list)}`;
}

function readRule(rule: unknown, list: string): Rule {
  // The compiled list already resolves include filters and affiliations. Its
  // optional trailing attributes do not filter the unqualified service list.
  const match = typeof rule === 'string' && /^(domain|full|keyword|regexp):(.+?)(?::@[!\w-]+(?:,@[!\w-]+)*)?$/.exec(rule);
  if (!match) throw new Error(`Unsupported V2Fly rule in ${list}: ${JSON.stringify(rule)}`);

  const [, type, value] = match;
  // Mihomo's classical rule parser uses commas as field separators.
  if (!value || /[,\r\n]/.test(value) || (type !== 'regexp' && !/^[a-z\d_.-]+$/i.test(value))) {
    throw new Error(`Unsupported V2Fly rule value in ${list}: ${JSON.stringify(rule)}`);
  }
  return { type: type as Rule['type'], value };
}

export async function buildServiceRules(clients: readonly Client[]) {
  const pinned = process.env.DLC_RELEASE;
  const endpoint = pinned ? `tags/${encodeURIComponent(pinned)}` : 'latest';
  const { tag_name: tag, target_commitish: commit, assets } = await (
    await fetchUpstream(`${releaseApi}/${endpoint}`)
  ).json() as Release;
  const digest = assets?.find(asset => asset.name === compiledFile)?.digest;
  if (!tag || !/^[0-9a-f]{40}$/.test(commit) || !digest || !/^sha256:[0-9a-f]{64}$/.test(digest)) {
    throw new Error(`V2Fly release ${tag ?? endpoint} lacks a commit or a SHA-256 digest for ${compiledFile}`);
  }

  const releaseUrl = `${repository}/releases/tag/${encodeURIComponent(tag)}`;
  const assetUrl = `${repository}/releases/download/${encodeURIComponent(tag)}/${compiledFile}`;
  const licenseSource = `${repository}/blob/${commit}/LICENSE`;
  const [compiled, license] = await Promise.all([
    fetchUpstream(assetUrl).then(response => response.arrayBuffer()),
    fetchUpstream(`https://raw.githubusercontent.com/v2fly/domain-list-community/${commit}/LICENSE`)
      .then(response => response.text()),
  ]);
  const data = Buffer.from(compiled);
  if (`sha256:${createHash('sha256').update(data).digest('hex')}` !== digest) {
    throw new Error(`V2Fly release ${tag} failed SHA-256 verification for ${compiledFile}`);
  }

  const { lists } = parse(data.toString('utf8')) as { lists: CompiledList[] };
  if (!Array.isArray(lists)) throw new Error(`V2Fly release ${tag} contains no compiled lists`);

  console.log(`V2Fly domain-list-community ${tag} (${commit})`);
  const artifacts = new Map([[licenseFile, license]]);
  for (const list of [...services.map(service => service.list), ...defaultProxyLists]) {
    const matches = lists.filter(entry => entry?.name === list);
    const [entry] = matches;
    if (matches.length !== 1 || !Array.isArray(entry.rules) || !entry.length || entry.rules.length !== entry.length) {
      throw new Error(`V2Fly release ${tag} has a missing or incomplete ${list} list`);
    }

    const rules = entry.rules.map(rule => readRule(rule, list));
    const header = [
      `# v2fly/domain-list-community ${list}, release ${tag}, commit ${commit}`,
      `# Source release: ${releaseUrl}`,
      `# MIT License, Copyright (c) 2018-2019 V2Ray: ${licenseSource}`,
      `# License distributed with this release: ${releaseRoot}/${licenseFile}`,
    ];
    for (const client of clients) {
      const entries: string[] = [];
      const differences: string[] = [];
      for (const { type, value } of rules) {
        if (client === 'shadowrocket' && type === 'regexp') {
          differences.push(`# Omitted hostname regexp unsupported by Shadowrocket RULE-SET: ${value}`);
          console.warn(`Shadowrocket ${list}: omitted unsupported hostname regexp ${value}`);
        } else {
          entries.push(`${ruleTypes[type]},${value}`);
        }
      }
      if (!entries.length) throw new Error(`V2Fly ${list} has no ${client} rules in release ${tag}`);
      console.log(`V2Fly ${list}: ${entries.length}/${rules.length} rules for ${client}`);
      artifacts.set(ruleFile(client, list), [...header, ...differences, ...entries, ''].join('\n'));
    }
  }
  return artifacts;
}
