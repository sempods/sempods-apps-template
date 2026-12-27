// For an existing Cloudflare Pages exception only. Run after build-site in
// place of appending the owner's site-headers verbatim. Keep this example
// in the installed package so it can use the builder's checks.
import { readFileSync, writeFileSync } from 'node:fs';
import { headersProblem } from '../../scripts/lib/published.mjs';
import { scriptPolicyFromHeaders } from '../../scripts/lib/script-policy.mjs';

export function frameHeaders(generated, own) {
  const policy = scriptPolicyFromHeaders(generated);
  const refusal = "frame-ancestors 'none'";
  if (!policy?.startsWith(refusal + ';') || !policy.includes('; script-src '))
    throw new Error('Missing generated script policy. Run build-site first.');
  const rules = own.replaceAll('\r', '').trimEnd().split(/(?=^\/)/m);
  const additions = rules.map((rule) => {
    if (!/Content-Security-Policy/im.test(rule.replace(/^#.*$/gm, ''))) return rule;
    const directives = rule.split('\n').filter((line) => /^\s*(?:! *)?Content-Security-Policy\b/i.test(line));
    const [remove, set] = directives;
    const frames = set?.match(/^  Content-Security-Policy: (frame-ancestors [^;\n]+)$/i)?.[1];
    if (directives.length !== 2 || remove !== '  ! Content-Security-Policy' || !frames)
      throw new Error('Expected a Pages detach followed by only frame-ancestors in site-headers. Review this rule.');
    return rule.replace(set, () => set + policy.slice(refusal.length));
  });
  const result = generated.trimEnd() + '\n' + additions.join('') + '\n';
  if (headersProblem(result) || result.split('\n').some((line) => line.length > 2000))
    throw new Error('Reduce the custom rules. Pages accepts 100 rules and 2000 characters per line.');
  return result;
}

if (import.meta.main) {
  const file = 'site-dist/_headers';
  const combined = frameHeaders(readFileSync(file, 'utf8'), readFileSync('site-headers', 'utf8'));
  writeFileSync(file, combined);
}
