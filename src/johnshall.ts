import { variants } from './proxy-config';

export const johnshallPage = 'https://johnshall.github.io/Shadowrocket-ADBlock-Rules-Forever';
export const johnshallLicense = 'https://creativecommons.org/licenses/by-sa/4.0/';

const upstream = [
  'https://raw.githubusercontent.com/Johnshall/Shadowrocket-ADBlock-Rules-Forever/release',
  johnshallPage,
];

type Variant = (typeof variants)[number];
export type JohnshallProfile = Variant & { lines: string[]; ruleStart: number; finalRule: number };

export function ruleText(line: string) {
  const text = line.trim();
  return /^(#|;|\/\/)/.test(text) ? '' : text.replace(/\s+#.*$/, '').trim();
}

function readProfile(variant: Variant, config: string): JohnshallProfile {
  const lines = config.replace(/^\uFEFF/, '').split(/\r?\n/);
  const ruleStart = lines.findIndex(line => line.trim() === '[Rule]');
  if (ruleStart === -1) throw new Error('Missing upstream [Rule] section');

  const nextSection = lines.findIndex((line, index) => index > ruleStart && line.trimStart().startsWith('['));
  const rules = lines.slice(ruleStart + 1, nextSection === -1 ? lines.length : nextSection).map(ruleText);
  const final = rules.findIndex(line => line.startsWith('FINAL,'));
  if (final === -1 || !/^FINAL,\s*(?:PROXY|DIRECT|REJECT)$/i.test(rules[final]) || rules.slice(final + 1).some(Boolean)) {
    throw new Error('The upstream [Rule] section must end with exactly one valid FINAL');
  }

  return { ...variant, lines, ruleStart, finalRule: ruleStart + 1 + final };
}

async function fetchProfile(variant: Variant): Promise<JohnshallProfile> {
  const errors: unknown[] = [];
  for (const base of [...upstream, ...upstream]) {
    const url = `${base}/${variant.source}`;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      return readProfile(variant, await response.text());
    } catch (error) {
      errors.push(error);
    }
  }
  throw new AggregateError(errors, `Unable to load ${variant.source}`);
}

export function fetchJohnshallProfiles() {
  return Promise.all(variants.map(fetchProfile));
}
