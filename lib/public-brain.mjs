// The public list's rules, shared by the sync script and the test.

// Brain folders that are private by nature: no file under them may go on the public list.
export const FORBIDDEN = [
  'accounts/', 'roles/', 'memory/', 'producer/', 'routines/', 'plugins/', 'research/', 'scripts/',
  '.claude/', '.github/', '.research-engine/', '_inbox/', 'docs/', 'governance/methodology/', 'governance/_raw/',
];

// public-brain.txt: one brain path per line; `#` starts a comment; blank lines are ignored.
export function readList(text) {
  const paths = text.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
  const dupes = paths.filter((p, i) => paths.indexOf(p) !== i);
  if (dupes.length) throw new Error(`public-brain.txt lists a path twice: ${dupes.join(', ')}`);
  return paths;
}
