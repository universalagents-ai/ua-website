// Reads a skill folder (Agent Skills format) and describes it the way the MCP Skills extension asks:
// its frontmatter as written, and every file with its SHA-256 digest and size.
// https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

// One `key: value` per line, plain text only. Anything YAML could read differently throws,
// because Claude refuses a skill whose listed frontmatter differs from its file.
function parseFrontmatter(markdown) {
  const [, head, body] = markdown.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  if (!head) throw new Error('SKILL.md has no frontmatter');
  const frontmatter = Object.fromEntries(head.split('\n').map(line => {
    const [, key, value] = line.match(/^([a-z-]+): ([A-Za-z].*)$/) ?? [];
    if (!key || /: | #|:$|\s$/.test(value) || /^(true|false|yes|no|on|off|null|y|n)$/i.test(value)) throw new Error(`frontmatter line is not plain text: ${line}`);
    return [key, value];
  }));
  return { frontmatter, body: body.trim() };
}

export function loadSkill(name) {
  const dir = new URL(`../src/skills/${name}/`, import.meta.url);
  const root = `skill://${name}`;
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.'))
    .map(f => `${f.parentPath}/${f.name}`.split(`/src/skills/${name}/`)[1].replace(/^\/+/, '')).sort()
    .map(path => {
      const bytes = readFileSync(new URL(path, dir));
      return { uri: `${root}/${path}`, text: bytes.toString('utf-8'), digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, size: bytes.length };
    });
  const uri = `${root}/SKILL.md`;
  const { frontmatter, body } = parseFrontmatter(files.find(f => f.uri === uri).text);
  if (frontmatter.name !== name || !frontmatter.description) throw new Error(`${name}: the frontmatter name must match the folder, with a description`);
  return { files, body, entry: { uri, frontmatter, resources: files.map(({ uri, digest, size }) => ({ uri, digest, size })) } };
}
