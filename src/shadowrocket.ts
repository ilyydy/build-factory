import {
  defaultProxyDomains,
  defaultProxyLists,
  ghproxyPrefix,
  latencyTest,
  regions,
  serviceRegions,
  services,
} from './proxy-config';
import { johnshallLicense, johnshallPage, type JohnshallProfile } from './johnshall';
import { serviceRuleUrl } from './service-rules';

const regionSubscription = '咕嘎云';
const testUrl = 'http://www.gstatic.com/generate_204';
const { intervalSeconds, toleranceMs, timeoutSeconds } = latencyTest;

const regionGroups = regions
  .map(({ name, shadowrocketAliases }) =>
    [
      `${name} = url-test`,
      regionSubscription,
      'use=true',
      `url=${testUrl}`,
      `interval=${intervalSeconds}`,
      `tolerance=${toleranceMs}`,
      `timeout=${timeoutSeconds}`,
      'select=0',
      `policy-regex-filter=(?i)(${name}|${shadowrocketAliases})`,
    ].join(','),
  );
const serviceGroups = services
  .map(({ name }) =>
    [
      `${name} = select`,
      ...serviceRegions,
      `interval=${intervalSeconds}`,
      `timeout=${timeoutSeconds}`,
      'select=0',
      `url=${testUrl}`,
    ].join(','),
  );

function ruleSet(list: string, policy: string) {
  return `RULE-SET,${ghproxyPrefix}${serviceRuleUrl('shadowrocket', list)},${policy}`;
}

const priorityRules = [
  ...defaultProxyDomains.map(domain => `DOMAIN-SUFFIX,${domain},PROXY`),
  ...services.map(({ list, name }) => ruleSet(list, name)),
];
const fallbackRules = defaultProxyLists.map(list => ruleSet(list, 'PROXY'));

function renderProfile(profile: JohnshallProfile) {
  const lines = [...profile.lines];
  lines.splice(profile.finalRule, 0, ...fallbackRules);
  lines.splice(profile.ruleStart + 1, 0, ...priorityRules);

  const groups = [...regionGroups, ...serviceGroups];
  const groupStart = lines.findIndex(line => line.trim() === '[Proxy Group]');
  if (groupStart === -1) {
    lines.splice(profile.ruleStart, 0, '[Proxy Group]', ...groups, '');
  } else {
    lines.splice(groupStart + 1, 0, ...groups);
  }

  return [
    `# Johnshall / Shadowrocket-ADBlock-Rules-Forever: ${johnshallPage}/${profile.source}`,
    `# Configuration adapted for ${profile.title} by build-factory (CC BY-SA 4.0: ${johnshallLicense})`,
    ...lines,
  ].join('\n');
}

export function buildShadowrocket(profiles: readonly JohnshallProfile[]) {
  return new Map(profiles.map(profile => [`${profile.name}.conf`, renderProfile(profile)]));
}
