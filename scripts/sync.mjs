#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const KIT_ROOT = path.resolve(__dirname, '..');

export const ALL_PLATFORMS = ['claude-code', 'codex', 'antigravity', 'cursor'];
const SHARED_AGENTS_PLATFORMS = ['codex', 'antigravity'];

export const MANIFEST_FILENAME = '.ds-workflow-kit-manifest.json';

export const CURATED_UPSTREAM_SKILLS = [
  'grilling',
  'grill-me',
  'tdd',
  'diagnosing-bugs',
  'code-review',
];

const PLATFORM_ALIASES = {
  claude: 'claude-code',
  'claude-code': 'claude-code',
  codex: 'codex',
  agy: 'antigravity',
  antigravity: 'antigravity',
  cursor: 'cursor',
};

const START_MARKER = '<!-- ds-workflow-kit:start -->';
const END_MARKER = '<!-- ds-workflow-kit:end -->';
const ADAPTER_PLACEHOLDER_RE = /<!--\s*ADAPTER:([a-z0-9-]+)\s*-->/g;
const UNRESOLVED_ADAPTER_RE = /<!--\s*ADAPTER:[^>]*-->/;
const FRONTMATTER_RE = /^(\uFEFF)?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const TEXT_EXTENSIONS = new Set(['.md', '.yaml', '.yml', '.json', '.txt', '.sh', '.mjs', '.js', '.ts']);

const DIRECTORY_LEVEL_WORKFLOW_IGNORES = new Set([
  '.workflow',
  '.workflow/',
  '/.workflow',
  '/.workflow/',
  '**/.workflow',
  '**/.workflow/',
]);

const CHILD_LEVEL_WORKFLOW_IGNORES = new Set([
  '.workflow/*',
  '/.workflow/*',
  '**/.workflow/*',
  '**/.workflow/**',
  '.workflow/**',
  '/.workflow/**',
]);

const UNINSTALL_PRUNE_ERROR =
  'Cannot combine --uninstall with --prune. Uninstall removes the kit; prune only deletes stale kit-owned files during a sync. Run them as separate commands.';

export function normalizePlatforms(input) {
  if (input == null || (Array.isArray(input) && input.length === 0)) {
    return [...ALL_PLATFORMS];
  }
  const raw = Array.isArray(input) ? input : [input];
  const tokens = [];
  for (const item of raw) {
    tokens.push(...String(item).split(','));
  }
  const result = [];
  for (const item of tokens) {
    const token = item.trim().toLowerCase();
    if (!token) continue;
    const normalized = PLATFORM_ALIASES[token];
    if (!normalized) {
      throw new Error(
        `Unknown platform "${item}". Valid values: ${ALL_PLATFORMS.join(', ')} (aliases: claude, agy).`,
      );
    }
    if (!result.includes(normalized)) {
      result.push(normalized);
    }
  }
  if (result.length === 0) {
    throw new Error('At least one valid platform must be specified.');
  }
  return result;
}

function toPosix(rel) {
  return String(rel).split(path.sep).join('/');
}

function fromPosix(rel) {
  return String(rel).split('/').join(path.sep);
}

function isSafeRel(rel) {
  if (typeof rel !== 'string' || rel.length === 0) return false;
  if (rel.includes('\\') || rel.includes('\0')) return false;
  if (path.isAbsolute(rel)) return false;
  const parts = rel.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function isSafeSkillName(name) {
  if (
    typeof name !== 'string' ||
    name.length === 0 ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    name === '.' ||
    name === '..'
  ) {
    return false;
  }
  const lower = name.toLowerCase();
  return lower !== 'third_party_notices.md' && lower !== MANIFEST_FILENAME.toLowerCase();
}

function isAllowedManifestFileRel(rel) {
  if (!isSafeRel(rel)) return false;
  const parts = rel.split('/');
  if (parts.length === 1) {
    return rel === 'THIRD_PARTY_NOTICES.md' || rel === MANIFEST_FILENAME;
  }
  return isSafeSkillName(parts[0]);
}

function pathEscapes(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

function detectNewline(content) {
  return content.includes('\r\n') ? '\r\n' : '\n';
}

function normalizeNewlines(text, nl) {
  return String(text).replace(/\r\n|\n|\r/g, nl);
}

function endsWithBlankLine(content) {
  return content.endsWith('\n\n') || content.endsWith('\r\n\r\n');
}

const START_MARKER_LINE_RE = /^[ \t]*<!-- ds-workflow-kit:start -->[ \t]*$/gm;
const END_MARKER_LINE_RE = /^[ \t]*<!-- ds-workflow-kit:end -->[ \t]*$/gm;

function collectMarkerMatches(content, source) {
  const matches = [];
  const matcher = new RegExp(source, 'gm');
  let match;
  while ((match = matcher.exec(content)) !== null) {
    matches.push({ index: match.index, length: match[0].length });
  }
  return matches;
}

function inspectMarkers(content) {
  const starts = collectMarkerMatches(content, START_MARKER_LINE_RE.source);
  const ends = collectMarkerMatches(content, END_MARKER_LINE_RE.source);
  if (starts.length > 1 || ends.length > 1) {
    throw new Error(
      `Malformed ds-workflow-kit markers detected (duplicate ${START_MARKER} or ${END_MARKER}).`,
    );
  }
  const startIdx = starts.length === 1 ? starts[0].index : -1;
  const endIdx = ends.length === 1 ? ends[0].index : -1;
  const startLen = starts.length === 1 ? starts[0].length : 0;
  const endLen = ends.length === 1 ? ends[0].length : 0;
  if ((startIdx !== -1 && endIdx === -1) || (startIdx === -1 && endIdx !== -1)) {
    throw new Error(
      `Malformed ds-workflow-kit markers detected (found only one of ${START_MARKER} / ${END_MARKER}).`,
    );
  }
  if (startIdx !== -1 && endIdx < startIdx) {
    throw new Error('Malformed ds-workflow-kit markers detected (end marker precedes start marker).');
  }
  return { startIdx, endIdx, startLen, endLen };
}

function flipAsciiCase(value) {
  return String(value).replace(/[A-Za-z]/g, (ch) =>
    ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase(),
  );
}

function probeCaseSensitivityInDir(dirPath) {
  let dir;
  try {
    dir = fs.opendirSync(dirPath);
  } catch (err) {
    if (err.code === 'EACCES' || err.code === 'EPERM' || err.code === 'ENOENT') return null;
    throw err;
  }
  try {
    let dirent;
    while ((dirent = dir.readSync()) !== null) {
      const entry = dirent.name;
      const flipped = flipAsciiCase(entry);
      if (flipped === entry) continue;
      let entryStat;
      try {
        entryStat = fs.lstatSync(path.join(dirPath, entry));
      } catch (err) {
        if (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM') continue;
        throw err;
      }
      try {
        const other = fs.lstatSync(path.join(dirPath, flipped));
        return other.dev === entryStat.dev && other.ino === entryStat.ino;
      } catch (err) {
        if (err.code === 'ENOENT') return false;
        if (err.code === 'EACCES' || err.code === 'EPERM') continue;
        throw err;
      }
    }
    return null;
  } finally {
    dir.closeSync();
  }
}

function isCaseInsensitiveFs(dir) {
  if (process.platform === 'win32') return true;
  let current = canonicalizeExistingRoot(dir);
  let existingDir = null;
  let existingStat = null;
  let targetDev = null;
  for (;;) {
    let st;
    try {
      st = fs.lstatSync(current);
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'EACCES' && err.code !== 'EPERM') throw err;
      const parent = path.dirname(current);
      if (parent === current) return process.platform === 'darwin';
      current = parent;
      continue;
    }
    if (!st.isSymbolicLink() && st.isDirectory()) {
      existingDir = current;
      existingStat = st;
      targetDev = st.dev;
      break;
    }
    const parent = path.dirname(current);
    if (parent === current) return process.platform === 'darwin';
    current = parent;
  }

  const first = probeCaseSensitivityInDir(existingDir);
  if (first !== null) return first;

  current = existingDir;
  let currentStat = existingStat;
  for (;;) {
    const parent = path.dirname(current);
    if (parent === current) return process.platform === 'darwin';
    let parentStat;
    try {
      parentStat = fs.lstatSync(parent);
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM') {
        return process.platform === 'darwin';
      }
      throw err;
    }
    if (parentStat.isSymbolicLink() || !parentStat.isDirectory() || parentStat.dev !== targetDev) {
      return process.platform === 'darwin';
    }
    const base = path.basename(current);
    const flipped = flipAsciiCase(base);
    if (flipped !== base) {
      try {
        const other = fs.lstatSync(path.join(parent, flipped));
        return other.dev === currentStat.dev && other.ino === currentStat.ino;
      } catch (err) {
        if (err.code === 'ENOENT') return false;
        if (err.code !== 'EACCES' && err.code !== 'EPERM') throw err;
      }
    }
    const probed = probeCaseSensitivityInDir(parent);
    if (probed !== null) return probed;
    current = parent;
    currentStat = parentStat;
  }
}

function fsPathKey(absPath, caseInsensitive) {
  const resolved = path.resolve(absPath);
  return caseInsensitive ? resolved.toLowerCase() : resolved;
}

function relPathKey(rel, caseInsensitive) {
  return caseInsensitive ? String(rel).toLowerCase() : String(rel);
}

function skillNameInSet(name, set, caseInsensitive) {
  return set.has(relPathKey(name, caseInsensitive));
}

function namedSetHas(set, name, caseInsensitive) {
  if (set.has(name)) return true;
  if (!caseInsensitive) return false;
  const key = String(name).toLowerCase();
  for (const item of set) {
    if (String(item).toLowerCase() === key) return true;
  }
  return false;
}

function detectCaseRenameFrom(targetPath) {
  const dir = path.dirname(targetPath);
  const want = path.basename(targetPath);
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const actual = names.find((name) => name !== want && name.toLowerCase() === want.toLowerCase());
  if (!actual) return null;
  const actualPath = path.join(dir, actual);
  try {
    const actualStat = fs.lstatSync(actualPath);
    const wantStat = fs.lstatSync(targetPath);
    if (actualStat.dev === wantStat.dev && actualStat.ino === wantStat.ino) return actualPath;
  } catch {
    return null;
  }
  return null;
}

function writesOverlapPath(writes, candidatePath, caseInsensitive) {
  const candidateKey = fsPathKey(candidatePath, caseInsensitive);
  const sep = path.sep;
  for (const item of writes) {
    const writeKey = fsPathKey(item.path, caseInsensitive);
    if (
      writeKey === candidateKey ||
      writeKey.startsWith(`${candidateKey}${sep}`) ||
      candidateKey.startsWith(`${writeKey}${sep}`)
    ) {
      return true;
    }
  }
  return false;
}

function stripUnescapedTrailingSpaces(line) {
  let end = line.length;
  while (end > 0 && line[end - 1] === ' ') {
    let backslashes = 0;
    for (let i = end - 2; i >= 0 && line[i] === '\\'; i -= 1) backslashes += 1;
    if (backslashes % 2 === 1) break;
    end -= 1;
  }
  return line.slice(0, end);
}

// Realpath the deepest existing ancestor so symlink parents (macOS /tmp -> /private/tmp)
// compare equal to fs.realpathSync results for links inside the target.
function canonicalizeExistingRoot(root) {
  const resolved = path.resolve(root);
  let current = resolved;
  const pending = [];
  while (true) {
    try {
      const real = fs.realpathSync(current);
      return pending.length === 0 ? real : path.join(real, ...pending);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      pending.unshift(path.basename(current));
      current = parent;
    }
  }
}

function walkTargetPath(resolvedRoot, targetPath, { allowFinalSymlink = false } = {}) {
  const root = path.resolve(resolvedRoot);
  const canonicalRoot = canonicalizeExistingRoot(root);
  const abs = path.resolve(targetPath);
  const rel = path.relative(root, abs);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Refusing to access path outside target directory: ${abs}`);
  }
  if (rel === '') {
    let st;
    try {
      st = fs.lstatSync(abs);
    } catch (err) {
      if (err.code === 'ENOENT') return { missing: true, finalSymlink: false, escapes: false };
      throw err;
    }
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing to follow intermediate symlink "${abs}".`);
    }
    return { missing: false, finalSymlink: false, escapes: false };
  }

  const parts = rel.split(path.sep).filter(Boolean);
  let current = root;
  for (let i = 0; i < parts.length; i += 1) {
    const next = path.join(current, parts[i]);
    let st;
    try {
      st = fs.lstatSync(next);
    } catch (err) {
      if (err.code === 'ENOENT') return { missing: true, finalSymlink: false, escapes: false };
      throw err;
    }

    const isLast = i === parts.length - 1;
    if (st.isSymbolicLink()) {
      if (!isLast) {
        throw new Error(`Refusing to follow intermediate symlink "${next}".`);
      }
      if (allowFinalSymlink) {
        let real = null;
        try {
          real = fs.realpathSync(next);
        } catch (err) {
          if (
            err.code === 'ENOENT' ||
            err.code === 'ELOOP' ||
            err.code === 'ENOTDIR' ||
            err.code === 'EACCES'
          ) {
            return { missing: false, finalSymlink: true, escapes: false, dangling: true };
          }
          throw new Error(`Refusing to follow symlink "${next}": ${err.message}`);
        }
        const escapes = pathEscapes(canonicalRoot, real);
        return { missing: false, finalSymlink: true, escapes, real };
      }
      let real = null;
      try {
        real = fs.realpathSync(next);
      } catch (err) {
        if (err.code === 'ENOENT') {
          return { missing: false, finalSymlink: true, escapes: false, dangling: true };
        }
        throw new Error(`Refusing to follow symlink "${next}": ${err.message}`);
      }
      const escapes = pathEscapes(canonicalRoot, real);
      return { missing: false, finalSymlink: true, escapes, real };
    }
    if (!isLast && !st.isDirectory()) {
      throw new Error(`Refusing to traverse non-directory "${next}".`);
    }
    current = next;
  }
  return { missing: false, finalSymlink: false, escapes: false };
}

function inspectContainedPath(resolvedTarget, targetPath, { bundleRoot = null, allowFinalSymlink = false } = {}) {
  const info = walkTargetPath(resolvedTarget, targetPath, { allowFinalSymlink });
  if (bundleRoot) {
    walkTargetPath(bundleRoot, targetPath, { allowFinalSymlink });
  }
  if (info.finalSymlink && !allowFinalSymlink) {
    const why = info.escapes ? ' because it escapes the target directory' : info.dangling ? ' (dangling symlink)' : '';
    throw new Error(`Refusing to access symlink "${targetPath}"${why}.`);
  }
  return info;
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function isTextRel(rel) {
  return TEXT_EXTENSIONS.has(path.extname(rel).toLowerCase());
}

function renderWithAdapters(content, platforms, kitRoot) {
  const rendered = content.replace(ADAPTER_PLACEHOLDER_RE, (_match, key) => {
    const parts = platforms.map((platform) => {
      const adapterFile = path.join(kitRoot, 'adapters', platform, `${key}.md`);
      if (!fs.existsSync(adapterFile)) {
        throw new Error(`Missing adapter snippet: ${adapterFile}`);
      }
      return readUtf8(adapterFile).trim();
    });
    return parts.join('\n\n');
  });

  if (UNRESOLVED_ADAPTER_RE.test(rendered)) {
    throw new Error('Unresolved ADAPTER placeholder remained after rendering.');
  }
  return rendered;
}

export function applySkillOverlay(skillMd, overlayContent) {
  const overlay = overlayContent.trim().replace(/^---\s*/, '').trim();
  const match = skillMd.match(FRONTMATTER_RE);
  if (match) {
    let frontmatter = match[0];
    if (frontmatter.charCodeAt(0) === 0xfeff) {
      frontmatter = frontmatter.slice(1);
    }
    if (!frontmatter.endsWith('\n')) {
      frontmatter += '\n';
    }
    const body = skillMd.slice(match[0].length).replace(/^\s+/, '');
    return `${frontmatter}${overlay}\n\n${body}`;
  }
  return `${overlay}\n\n${skillMd.replace(/^\uFEFF/, '').replace(/^\s+/, '')}`;
}

function isWorkflowNegationPattern(pattern) {
  return (
    pattern === '.workflow' ||
    pattern.startsWith('.workflow/') ||
    pattern === '/.workflow' ||
    pattern.startsWith('/.workflow/') ||
    pattern === '**/.workflow' ||
    pattern.startsWith('**/.workflow/')
  );
}

function classifyGitignore(existingContent) {
  let dirIgnored = false;
  let childrenIgnored = false;
  let hasWorkflowNegation = false;
  if (!existingContent) {
    return { hasCoveringIgnore: false, hasWorkflowNegation: false, negationUncoversRoot: false };
  }
  for (const rawLine of existingContent.split(/\r?\n/)) {
    if (rawLine.startsWith('#')) continue;
    const patternLine = stripUnescapedTrailingSpaces(rawLine);
    if (!patternLine) continue;
    const negated = patternLine.startsWith('!');
    const pattern = negated ? patternLine.slice(1) : patternLine;
    if (negated) {
      if (isWorkflowNegationPattern(pattern)) hasWorkflowNegation = true;
      if (DIRECTORY_LEVEL_WORKFLOW_IGNORES.has(pattern)) dirIgnored = false;
      if (CHILD_LEVEL_WORKFLOW_IGNORES.has(pattern)) childrenIgnored = false;
      continue;
    }
    if (DIRECTORY_LEVEL_WORKFLOW_IGNORES.has(pattern)) dirIgnored = true;
    if (CHILD_LEVEL_WORKFLOW_IGNORES.has(pattern)) childrenIgnored = true;
  }
  const hasCoveringIgnore = dirIgnored || childrenIgnored;
  const negationUncoversRoot = !hasCoveringIgnore && hasWorkflowNegation;
  return { hasCoveringIgnore, hasWorkflowNegation, negationUncoversRoot };
}

export function gitignoreHasWorkflowRule(existingContent) {
  const status = classifyGitignore(existingContent);
  return status.hasCoveringIgnore && !status.negationUncoversRoot;
}

function collectFilesRecursive(dirPath, baseDir = dirPath, { rejectSymlinks = false } = {}) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isSymbolicLink()) {
      if (rejectSymlinks) {
        throw new Error(`Refusing to follow symlink "${fullPath}".`);
      }
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(fullPath, baseDir, { rejectSymlinks }));
    } else if (entry.isFile()) {
      files.push({
        fullPath,
        relativePath: path.relative(baseDir, fullPath),
      });
    }
  }
  return files;
}

function listFileRels(dir, base) {
  let ownStat;
  try {
    ownStat = fs.lstatSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  if (ownStat.isSymbolicLink() || !ownStat.isDirectory()) {
    return [toPosix(path.relative(base, dir))];
  }
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      out.push(toPosix(path.relative(base, full)));
      continue;
    }
    if (entry.isDirectory()) {
      out.push(...listFileRels(full, base));
      continue;
    }
    if (entry.isFile()) out.push(toPosix(path.relative(base, full)));
  }
  return out;
}

function walkUnfollowed(root, relParts) {
  const resolvedRoot = path.resolve(root);
  let current = resolvedRoot;
  let st = null;
  for (let i = 0; i < relParts.length; i += 1) {
    const part = relParts[i];
    if (!part || part === '.' || part === '..' || part.includes('/') || part.includes('\\')) {
      throw new Error(`Invalid upstream path component ${JSON.stringify(part)}.`);
    }
    const next = path.join(current, part);
    if (pathEscapes(resolvedRoot, next)) {
      throw new Error(`Refusing to access path outside upstream directory: ${next}`);
    }
    try {
      st = fs.lstatSync(next);
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return { missing: true, path: next };
      throw err;
    }
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing to follow symlink "${next}".`);
    }
    if (i < relParts.length - 1 && !st.isDirectory()) {
      return { missing: true, path: next };
    }
    current = next;
  }
  return { missing: false, path: current, stat: st };
}

function resolveUpstreamSkillDir(upstreamRoot, skillName) {
  if (!isSafeSkillName(skillName)) {
    throw new Error(`Invalid upstream skill name ${JSON.stringify(skillName)}.`);
  }
  const candidates = [
    ['skills', skillName],
    ['skills', 'engineering', skillName],
    ['skills', 'productivity', skillName],
    [skillName],
  ];
  for (const parts of candidates) {
    const dirInfo = walkUnfollowed(upstreamRoot, parts);
    if (dirInfo.missing) continue;
    if (!dirInfo.stat.isDirectory()) continue;
    const skillMd = walkUnfollowed(upstreamRoot, [...parts, 'SKILL.md']);
    if (skillMd.missing) continue;
    if (!skillMd.stat.isFile()) {
      throw new Error(`Upstream SKILL.md is not a regular file: ${skillMd.path}`);
    }
    return dirInfo.path;
  }
  throw new Error(
    `Upstream skill "${skillName}" not found under ${upstreamRoot} (checked flat and engineering/productivity layouts).`,
  );
}

function discoverSkillSources(kitRoot, upstreamDir) {
  const skills = new Map();

  const resolvedUpstream = upstreamDir
    ? path.resolve(upstreamDir)
    : path.join(kitRoot, 'upstream', 'mattpocock');

  for (const name of CURATED_UPSTREAM_SKILLS) {
    const srcDir = resolveUpstreamSkillDir(resolvedUpstream, name);
    skills.set(name, { name, srcDir, source: 'upstream' });
  }

  const coreSkillsDir = path.join(kitRoot, 'core', 'skills');
  const coreEntries = fs
    .readdirSync(coreSkillsDir, { withFileTypes: true })
    .filter((entry) => !entry.isSymbolicLink() && entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of coreEntries) {
    if (skills.has(entry.name)) {
      throw new Error(`Skill name collision between core and upstream: "${entry.name}".`);
    }
    skills.set(entry.name, {
      name: entry.name,
      srcDir: path.join(coreSkillsDir, entry.name),
      source: 'core',
    });
  }

  return [...skills.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function collectKnownOwnedRels(skillSources) {
  const owned = new Set(['THIRD_PARTY_NOTICES.md', MANIFEST_FILENAME]);
  for (const skill of skillSources) {
    for (const file of collectFilesRecursive(skill.srcDir, skill.srcDir, {
      rejectSymlinks: skill.source === 'upstream',
    })) {
      owned.add(toPosix(path.join(skill.name, file.relativePath)));
    }
    if (skill.name === 'ds-workflow') {
      owned.add('ds-workflow/references/sop.md');
    }
  }
  return owned;
}

export function upsertMarkedSection(existingContent, blockBody) {
  const nl = detectNewline(existingContent || '');
  const body = normalizeNewlines(String(blockBody).trim(), nl);
  const markedBlock = `${START_MARKER}${nl}${body}${nl}${END_MARKER}`;
  if (!existingContent || !existingContent.trim()) {
    return `${markedBlock}${nl}`;
  }

  const { startIdx, endIdx, endLen } = inspectMarkers(existingContent);

  if (startIdx !== -1 && endIdx !== -1) {
    const before = existingContent.slice(0, startIdx);
    let afterStart = endIdx + endLen;
    while (
      afterStart < existingContent.length &&
      (existingContent[afterStart] === ' ' || existingContent[afterStart] === '\t')
    ) {
      afterStart += 1;
    }
    const after = existingContent.slice(afterStart);
    return `${before}${markedBlock}${after}`;
  }

  const trimmed = existingContent.replace(/\s+$/, '');
  return `${trimmed}${nl}${nl}${markedBlock}${nl}`;
}

export function stripMarkedSection(existingContent) {
  if (!existingContent) {
    return { changed: false, content: '' };
  }

  const { startIdx, endIdx, endLen } = inspectMarkers(existingContent);
  if (startIdx === -1 && endIdx === -1) {
    return { changed: false, content: existingContent };
  }

  let spliceEnd = endIdx + endLen;
  while (
    spliceEnd < existingContent.length &&
    (existingContent[spliceEnd] === ' ' || existingContent[spliceEnd] === '\t')
  ) {
    spliceEnd += 1;
  }
  if (existingContent.startsWith('\r\n', spliceEnd)) spliceEnd += 2;
  else if (existingContent.startsWith('\n', spliceEnd)) spliceEnd += 1;

  const before = existingContent.slice(0, startIdx);
  const after = existingContent.slice(spliceEnd);
  const beforeCore = before.replace(/(\r?\n)+$/, '');
  const afterCore = after.replace(/^(\r?\n)+/, '');
  const nl = detectNewline(existingContent);

  if (!beforeCore && !afterCore) {
    return { changed: true, content: '' };
  }
  if (!beforeCore) {
    const content = afterCore.endsWith('\n') ? afterCore : `${afterCore}${nl}`;
    return { changed: true, content };
  }
  if (!afterCore) {
    return { changed: true, content: `${beforeCore}${nl}` };
  }

  const beforeNewlines = before.match(/(\r?\n)+$/)?.[0] || '';
  const afterNewlines = after.match(/^(\r?\n)+/)?.[0] || '';
  const newlineCount = `${beforeNewlines}${afterNewlines}`.replace(/\r/g, '').length;
  const join = newlineCount >= 2 ? `${nl}${nl}` : nl;
  let content = `${beforeCore}${join}${afterCore}`;
  if (!content.endsWith('\n')) content += nl;
  return { changed: true, content };
}

function ensureGitignoreEntry(existingContent, entry) {
  const status = classifyGitignore(existingContent);
  const covered = status.hasCoveringIgnore && !status.negationUncoversRoot;
  if (status.hasCoveringIgnore || status.hasWorkflowNegation) {
    return {
      changed: false,
      content: existingContent,
      warning: covered
        ? null
        : '`.gitignore` does not cover root `.workflow/` because a negation rule is present; `.workflow/` was not appended. Scratch files under `.workflow/` may be committed.',
    };
  }

  const nl = existingContent && existingContent.includes('\r\n') ? '\r\n' : '\n';
  let prefix = existingContent || '';
  if (prefix && !prefix.endsWith('\n')) prefix += nl;
  const separator = prefix && !endsWithBlankLine(prefix) ? nl : '';
  return {
    changed: true,
    content: `${prefix}${separator}# Local workflow scratch files (ds-workflow-kit)${nl}${entry}${nl}`,
    warning: null,
  };
}

function createMutationPlan() {
  return {
    writes: [],
    unlinks: [],
    dirRemoves: [],
    pruneDirs: [],
  };
}

function recordWrite(plan, actions, resolvedTarget, targetPath, content, { bundleRoot = null } = {}) {
  const info = inspectContainedPath(resolvedTarget, targetPath, { bundleRoot, allowFinalSymlink: false });
  if (!info.missing) {
    const st = fs.lstatSync(targetPath);
    if (st.isDirectory()) {
      throw new Error(`Refusing to write to directory path "${targetPath}".`);
    }
  }

  const existed = !info.missing;
  const caseRenameFrom = existed && plan.caseInsensitive ? detectCaseRenameFrom(targetPath) : null;
  let current = null;
  if (existed) {
    current = Buffer.isBuffer(content) ? fs.readFileSync(targetPath) : fs.readFileSync(targetPath, 'utf8');
  }
  const same =
    existed &&
    (Buffer.isBuffer(content) ? Buffer.isBuffer(current) && current.equals(content) : current === content);
  const status = !existed ? 'create' : same && !caseRenameFrom ? 'unchanged' : 'update';
  actions.push({ path: targetPath, status });
  plan.writes.push({ path: targetPath, content, status, caseRenameFrom });
}

function recordUnlink(plan, actions, resolvedTarget, targetPath, { bundleRoot = null } = {}) {
  const info = inspectContainedPath(resolvedTarget, targetPath, { bundleRoot, allowFinalSymlink: true });
  if (info.missing) return;
  if (!info.finalSymlink) {
    const st = fs.lstatSync(targetPath);
    if (st.isDirectory()) {
      throw new Error(`Refusing to delete directory "${targetPath}" as a file.`);
    }
  }
  actions.push({ path: targetPath, status: 'remove' });
  plan.unlinks.push(targetPath);
}

function recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, skillName) {
  if (!isSafeSkillName(skillName)) {
    throw new Error(`Refusing to remove invalid skill directory name ${JSON.stringify(skillName)}.`);
  }
  const expected = path.join(outputDir, skillName);
  if (path.resolve(skillDir) !== path.resolve(expected)) {
    throw new Error(`Refusing to remove skill directory outside bundle: ${skillDir}`);
  }
  inspectContainedPath(resolvedTarget, skillDir, { bundleRoot: outputDir, allowFinalSymlink: true });
  let st;
  try {
    st = fs.lstatSync(skillDir);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  if (st.isSymbolicLink()) {
    recordUnlink(plan, actions, resolvedTarget, skillDir, { bundleRoot: outputDir });
    return;
  }
  if (!st.isDirectory()) {
    recordUnlink(plan, actions, resolvedTarget, skillDir, { bundleRoot: outputDir });
    return;
  }
  actions.push({ path: skillDir, status: 'remove' });
  plan.dirRemoves.push(skillDir);
}

function applyPlan(plan, dryRun) {
  if (dryRun) return;
  const caseInsensitive = plan.caseInsensitive === true;
  const writeSet = new Set(plan.writes.map((item) => fsPathKey(item.path, caseInsensitive)));

  for (const item of plan.writes) {
    if (item.caseRenameFrom) {
      try {
        fs.unlinkSync(item.caseRenameFrom);
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    }
  }

  for (const item of plan.writes) {
    if (item.status === 'unchanged') continue;
    fs.mkdirSync(path.dirname(item.path), { recursive: true });
    if (Buffer.isBuffer(item.content)) fs.writeFileSync(item.path, item.content);
    else fs.writeFileSync(item.path, item.content, 'utf8');
  }
  const seenUnlinks = new Set();
  for (const targetPath of plan.unlinks) {
    const key = fsPathKey(targetPath, caseInsensitive);
    if (writeSet.has(key) || seenUnlinks.has(key)) continue;
    seenUnlinks.add(key);
    try {
      fs.unlinkSync(targetPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  for (const dir of plan.dirRemoves) {
    if (writesOverlapPath(plan.writes, dir, caseInsensitive)) continue;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const dir of plan.pruneDirs) {
    pruneEmptySubdirectories(dir);
  }
}

function readExistingTargetUtf8(resolvedTarget, targetPath, { bundleRoot = null } = {}) {
  const info = walkTargetPath(resolvedTarget, targetPath);
  if (bundleRoot) walkTargetPath(bundleRoot, targetPath);
  if (info.missing) return '';
  if (info.finalSymlink) {
    const why = info.escapes ? ' because it escapes the target directory' : '';
    throw new Error(`Refusing to read through symlink "${targetPath}"${why}.`);
  }
  const st = fs.lstatSync(targetPath);
  if (st.isDirectory()) {
    throw new Error(`Refusing to read directory path "${targetPath}".`);
  }
  return readUtf8(targetPath);
}

function buildThirdPartyNotices(kitRoot, upstreamDir) {
  const resolvedUpstream = upstreamDir
    ? path.resolve(upstreamDir)
    : path.join(kitRoot, 'upstream', 'mattpocock');
  const candidates = [
    { root: resolvedUpstream, parts: ['LICENSE'] },
    { root: path.join(kitRoot, 'upstream', 'mattpocock'), parts: ['LICENSE'] },
  ];
  let license = 'MIT License (see upstream/mattpocock/LICENSE).';
  for (const candidate of candidates) {
    const info = walkUnfollowed(candidate.root, candidate.parts);
    if (info.missing) continue;
    if (!info.stat.isFile()) {
      throw new Error(`Upstream LICENSE is not a regular file: ${info.path}`);
    }
    license = readUtf8(info.path).trim();
    break;
  }
  return `# Third-party notices

Skills copied from \`upstream/mattpocock/\` come from [mattpocock/skills](https://github.com/mattpocock/skills) and are included under the following license. Core kit skills, overlays, adapters, and \`scripts/sync.mjs\` are covered by the kit root \`LICENSE\`.

${license}
`;
}

function skillBundlesFor(resolvedTarget, selectedPlatforms) {
  const skillBundles = [];
  const agentsPlatforms = selectedPlatforms.filter((p) => SHARED_AGENTS_PLATFORMS.includes(p));
  if (agentsPlatforms.length > 0) {
    skillBundles.push({
      outputDir: path.join(resolvedTarget, '.agents', 'skills'),
      adapters: agentsPlatforms,
    });
  }
  if (selectedPlatforms.includes('claude-code')) {
    skillBundles.push({
      outputDir: path.join(resolvedTarget, '.claude', 'skills'),
      adapters: ['claude-code'],
    });
  }
  if (selectedPlatforms.includes('cursor')) {
    skillBundles.push({
      outputDir: path.join(resolvedTarget, '.cursor', 'skills'),
      adapters: ['cursor'],
    });
  }
  return { skillBundles, agentsPlatforms };
}

function mergeInstalledSharedPlatforms(resolvedTarget, agentsPlatforms, replaceSharedPlatforms) {
  if (replaceSharedPlatforms || agentsPlatforms.length === 0) return agentsPlatforms;
  const previous = readManifest(resolvedTarget, path.join(resolvedTarget, '.agents', 'skills'));
  if (!previous) return agentsPlatforms;
  const merged = [];
  // Requested order first so a repeated sync stays idempotent. Manifest platforms are
  // stored sorted, which would otherwise reshuffle adapter snippets on the next run.
  for (const platform of [...agentsPlatforms, ...previous.platforms]) {
    if (!SHARED_AGENTS_PLATFORMS.includes(platform) || merged.includes(platform)) continue;
    merged.push(platform);
  }
  return merged.length > 0 ? merged : agentsPlatforms;
}

function readManifest(resolvedTarget, outputDir) {
  const manifestPath = path.join(outputDir, MANIFEST_FILENAME);
  const info = inspectContainedPath(resolvedTarget, manifestPath, { bundleRoot: outputDir, allowFinalSymlink: false });
  if (info.missing) return null;
  let st;
  try {
    st = fs.lstatSync(manifestPath);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  if (st.isDirectory() || !st.isFile()) {
    throw new Error(`Corrupted kit manifest "${manifestPath}": expected a regular file.`);
  }
  const raw = fs.readFileSync(manifestPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Corrupted kit manifest "${manifestPath}": ${err.message}`);
    }
    throw err;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Corrupted kit manifest "${manifestPath}": expected a JSON object.`);
  }
  const files = Array.isArray(parsed.files) ? parsed.files : null;
  if (parsed.files != null && !Array.isArray(parsed.files)) {
    throw new Error(`Corrupted kit manifest "${manifestPath}": "files" must be an array.`);
  }
  const safeFiles = [];
  for (const rel of files || []) {
    if (typeof rel !== 'string' || !isAllowedManifestFileRel(rel)) {
      throw new Error(`Corrupted kit manifest "${manifestPath}": invalid path ${JSON.stringify(rel)}.`);
    }
    safeFiles.push(rel);
  }

  let platforms = [];
  if (parsed.platforms != null) {
    if (
      !Array.isArray(parsed.platforms) ||
      parsed.platforms.length === 0 ||
      parsed.platforms.some((item) => typeof item !== 'string' || !ALL_PLATFORMS.includes(item))
    ) {
      throw new Error(`Corrupted kit manifest "${manifestPath}": invalid "platforms".`);
    }
    platforms = parsed.platforms;
  }

  let skills = [];
  if (parsed.skills != null) {
    if (!Array.isArray(parsed.skills) || parsed.skills.some((item) => !isSafeSkillName(item))) {
      throw new Error(`Corrupted kit manifest "${manifestPath}": invalid "skills".`);
    }
    skills = parsed.skills;
  }

  const bundleRel = toPosix(path.relative(resolvedTarget, outputDir));
  if (bundleRel === '.agents/skills') {
    if (platforms.length === 0 || platforms.some((item) => !SHARED_AGENTS_PLATFORMS.includes(item))) {
      throw new Error(`Corrupted kit manifest "${manifestPath}": shared bundle platforms must be codex and/or antigravity.`);
    }
  }

  return {
    platforms,
    skills,
    files: safeFiles,
  };
}

function renderManifest(platforms, skills, files) {
  return `${JSON.stringify(
    {
      platforms: [...platforms].sort(),
      skills: [...skills].sort(),
      files: [...files].sort(),
    },
    null,
    2,
  )}\n`;
}

function relativeToTarget(resolvedTarget, absPath) {
  return toPosix(path.relative(resolvedTarget, absPath));
}

function pruneEmptySubdirectories(dir) {
  let stat;
  try {
    stat = fs.lstatSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    const child = path.join(dir, entry.name);
    pruneEmptySubdirectories(child);
    let remaining;
    try {
      remaining = fs.readdirSync(child);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    if (remaining.length === 0) fs.rmdirSync(child);
  }
}

function uniqueSafeNames(names, caseInsensitive) {
  const out = [];
  const seen = new Set();
  for (const name of names) {
    if (!isSafeSkillName(name)) continue;
    const key = relPathKey(name, caseInsensitive);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function uniqueAllowedRels(rels, caseInsensitive) {
  const out = [];
  const seen = new Set();
  for (const rel of rels) {
    const posix = toPosix(rel);
    if (!isAllowedManifestFileRel(posix)) continue;
    const key = relPathKey(posix, caseInsensitive);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(posix);
  }
  return out;
}

function removeKitOwnedEntries(
  plan,
  resolvedTarget,
  outputDir,
  manifest,
  skillNames,
  knownOwnedRels,
  actions,
  warnings,
) {
  const caseInsensitive = plan.caseInsensitive === true;
  const skills = new Set(
    uniqueSafeNames([...(skillNames || []), ...((manifest && manifest.skills) || [])], caseInsensitive),
  );
  const knownOwnedKeys = new Set(
    [...knownOwnedRels].map((rel) => relPathKey(toPosix(rel), caseInsensitive)),
  );

  if (!manifest) {
    let outputDirExists = false;
    try {
      const outputStat = fs.lstatSync(outputDir);
      outputDirExists = outputStat.isDirectory() || outputStat.isSymbolicLink();
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    if (outputDirExists) {
      warnings.push(
        `No ${MANIFEST_FILENAME} in ${relativeToTarget(resolvedTarget, outputDir)}; uninstall will only remove known kit-owned files and will preserve unrecognized files.`,
      );
    }
    const removedSkillDirs = new Set();
    for (const name of [...skills].sort()) {
      const skillDir = path.join(outputDir, name);
      let ownStat;
      try {
        ownStat = fs.lstatSync(skillDir);
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        throw err;
      }
      if (ownStat.isSymbolicLink() || !ownStat.isDirectory()) {
        recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
        removedSkillDirs.add(name);
        continue;
      }
      let leftovers = [];
      try {
        leftovers = listFileRels(skillDir, outputDir).filter(
          (rel) => !knownOwnedKeys.has(relPathKey(rel, caseInsensitive)),
        );
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        throw err;
      }
      if (leftovers.length === 0) {
        recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
        removedSkillDirs.add(name);
      } else {
        warnings.push(
          `Uninstall left ${relativeToTarget(resolvedTarget, skillDir)} in place because it still contains files that are not owned by ds-workflow-kit.`,
        );
      }
    }
    const seenUnlinkKeys = new Set();
    for (const rel of [...knownOwnedRels].sort()) {
      if (!isAllowedManifestFileRel(rel)) continue;
      const top = rel.split('/')[0];
      if (namedSetHas(removedSkillDirs, top, caseInsensitive)) continue;
      const key = relPathKey(rel, caseInsensitive);
      if (seenUnlinkKeys.has(key)) continue;
      seenUnlinkKeys.add(key);
      recordUnlink(plan, actions, resolvedTarget, path.join(outputDir, fromPosix(rel)), {
        bundleRoot: outputDir,
      });
    }
    for (const name of [...skills].sort()) {
      if (namedSetHas(removedSkillDirs, name, caseInsensitive)) continue;
      plan.pruneDirs.push(path.join(outputDir, name));
    }
    return;
  }

  const ownedRels = uniqueAllowedRels(
    [...(manifest.files || []), 'THIRD_PARTY_NOTICES.md', MANIFEST_FILENAME],
    caseInsensitive,
  );
  const ownedKeys = new Set(ownedRels.map((rel) => relPathKey(rel, caseInsensitive)));

  const removedSkillDirs = new Set();
  for (const name of [...skills].sort()) {
    const skillDir = path.join(outputDir, name);
    let ownStat;
    try {
      ownStat = fs.lstatSync(skillDir);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    if (ownStat.isSymbolicLink() || !ownStat.isDirectory()) {
      recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
      removedSkillDirs.add(name);
      continue;
    }
    const leftovers = listFileRels(skillDir, outputDir).filter(
      (rel) => !ownedKeys.has(relPathKey(rel, caseInsensitive)),
    );
    if (leftovers.length === 0) {
      recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
      removedSkillDirs.add(name);
    } else {
      warnings.push(
        `Uninstall left ${relativeToTarget(resolvedTarget, skillDir)} in place because it still contains files that are not owned by ds-workflow-kit.`,
      );
    }
  }

  const seenUnlinkKeys = new Set();
  for (const rel of [...ownedRels].sort()) {
    const top = rel.split('/')[0];
    if (namedSetHas(removedSkillDirs, top, caseInsensitive)) continue;
    const key = relPathKey(rel, caseInsensitive);
    if (seenUnlinkKeys.has(key)) continue;
    seenUnlinkKeys.add(key);
    recordUnlink(plan, actions, resolvedTarget, path.join(outputDir, fromPosix(rel)), {
      bundleRoot: outputDir,
    });
  }

  for (const name of [...skills].sort()) {
    if (namedSetHas(removedSkillDirs, name, caseInsensitive)) continue;
    plan.pruneDirs.push(path.join(outputDir, name));
  }
}

function stripEntryFile(plan, resolvedTarget, filePath, actions) {
  const info = walkTargetPath(resolvedTarget, filePath);
  if (info.missing) return;
  if (info.finalSymlink) {
    throw new Error(`Refusing to modify symlink at "${filePath}".`);
  }
  const st = fs.lstatSync(filePath);
  if (st.isDirectory()) {
    throw new Error(`Refusing to read directory path "${filePath}".`);
  }
  const { changed, content } = stripMarkedSection(readUtf8(filePath));
  if (!changed) return;
  if (!content.trim()) {
    recordUnlink(plan, actions, resolvedTarget, filePath);
  } else {
    recordWrite(plan, actions, resolvedTarget, filePath, content);
  }
}

function cleanupOwnedPaths({
  plan,
  resolvedTarget,
  outputDir,
  previous,
  nextFiles,
  nextSkills,
  prune,
  actions,
  warnings,
}) {
  if (!previous) return;
  const caseInsensitive = plan.caseInsensitive === true;
  const nextSet = new Set((nextFiles || []).map((rel) => relPathKey(rel, caseInsensitive)));
  const nextSkillSet = new Set((nextSkills || []).map((name) => relPathKey(name, caseInsensitive)));
  const removedSkillDirs = new Set();

  if (prune) {
    const owned = new Set(
      (previous.files || []).filter(isAllowedManifestFileRel).map((rel) => relPathKey(rel, caseInsensitive)),
    );
    const seenSkills = new Set();
    for (const name of previous.skills || []) {
      if (!isSafeSkillName(name)) continue;
      const skillKey = relPathKey(name, caseInsensitive);
      if (seenSkills.has(skillKey)) continue;
      seenSkills.add(skillKey);
      if (skillNameInSet(name, nextSkillSet, caseInsensitive)) continue;
      const skillDir = path.join(outputDir, name);
      let ownStat;
      try {
        ownStat = fs.lstatSync(skillDir);
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        throw err;
      }
      if (ownStat.isSymbolicLink() || !ownStat.isDirectory()) {
        recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
        removedSkillDirs.add(name);
        continue;
      }
      const leftovers = listFileRels(skillDir, outputDir).filter(
        (rel) => !owned.has(relPathKey(rel, caseInsensitive)) && !nextSet.has(relPathKey(rel, caseInsensitive)),
      );
      if (leftovers.length === 0) {
        recordRemoveSkillDir(plan, actions, resolvedTarget, outputDir, skillDir, name);
        removedSkillDirs.add(name);
      } else {
        warnings.push(
          `Prune left ${relativeToTarget(resolvedTarget, skillDir)} in place because it still contains files that are not owned by ds-workflow-kit.`,
        );
      }
    }
  }

  const seenFiles = new Set();
  for (const rel of previous.files || []) {
    if (!isAllowedManifestFileRel(rel)) continue;
    const fileKey = relPathKey(rel, caseInsensitive);
    if (seenFiles.has(fileKey)) continue;
    seenFiles.add(fileKey);
    if (nextSet.has(fileKey)) continue;
    const top = rel.split('/')[0];
    if (namedSetHas(removedSkillDirs, top, caseInsensitive)) continue;
    if (!prune) {
      if (rel === 'THIRD_PARTY_NOTICES.md' || rel === MANIFEST_FILENAME) continue;
      if (!skillNameInSet(top, nextSkillSet, caseInsensitive)) continue;
    }
    recordUnlink(plan, actions, resolvedTarget, path.join(outputDir, fromPosix(rel)), {
      bundleRoot: outputDir,
    });
  }

  for (const name of nextSkills) {
    if (!isSafeSkillName(name)) continue;
    plan.pruneDirs.push(path.join(outputDir, name));
  }
}

function syncSkillBundles({
  plan,
  resolvedTarget,
  selectedPlatforms,
  kitRoot,
  upstreamDir,
  prune,
  actions,
  warnings,
  replaceSharedPlatforms = false,
}) {
  const sopPath = path.join(kitRoot, 'core', 'sop.md');
  const overlaysDir = path.join(kitRoot, 'overlays');
  const entryRuleBody = readUtf8(path.join(kitRoot, 'core', 'entry-rule.md')).trim();
  const bundled = skillBundlesFor(resolvedTarget, selectedPlatforms);
  const skillBundles = bundled.skillBundles;
  let agentsPlatforms = mergeInstalledSharedPlatforms(
    resolvedTarget,
    bundled.agentsPlatforms,
    replaceSharedPlatforms,
  );
  const agentsDir = path.join(resolvedTarget, '.agents', 'skills');
  for (const bundle of skillBundles) {
    if (bundle.outputDir === agentsDir) bundle.adapters = agentsPlatforms;
  }
  const skillSources = discoverSkillSources(kitRoot, upstreamDir);
  const sopContent = readUtf8(sopPath);
  const notices = buildThirdPartyNotices(kitRoot, upstreamDir);
  const expectedSkillNames = skillSources.map((skill) => skill.name);

  for (const bundle of skillBundles) {
    inspectContainedPath(resolvedTarget, bundle.outputDir, { allowFinalSymlink: false });
    const outputDirExisted = fs.existsSync(bundle.outputDir);
    const previous = outputDirExisted ? readManifest(resolvedTarget, bundle.outputDir) : null;
    if (prune && outputDirExisted && !previous) {
      warnings.push(
        `No ${MANIFEST_FILENAME} in ${relativeToTarget(resolvedTarget, bundle.outputDir)}; --prune left unknown skill directories untouched.`,
      );
    }

    const written = [];
    for (const skill of skillSources) {
      const destSkillDir = path.join(bundle.outputDir, skill.name);
      const files = collectFilesRecursive(skill.srcDir, skill.srcDir, {
        rejectSymlinks: skill.source === 'upstream',
      });
      const overlayPath = path.join(overlaysDir, `${skill.name}.md`);
      const overlayContent = fs.existsSync(overlayPath) ? readUtf8(overlayPath).trim() : null;

      for (const file of files) {
        const rel = toPosix(file.relativePath);
        const destPath = path.join(destSkillDir, file.relativePath);
        if (isTextRel(rel)) {
          let raw = readUtf8(file.fullPath);
          if (rel === 'SKILL.md' && overlayContent) {
            raw = applySkillOverlay(raw, overlayContent);
          }
          const rendered = renderWithAdapters(raw, bundle.adapters, kitRoot);
          recordWrite(plan, actions, resolvedTarget, destPath, rendered, { bundleRoot: bundle.outputDir });
        } else {
          const buf = fs.readFileSync(file.fullPath);
          recordWrite(plan, actions, resolvedTarget, destPath, buf, { bundleRoot: bundle.outputDir });
        }
        written.push(toPosix(path.join(skill.name, file.relativePath)));
      }

      if (skill.name === 'ds-workflow') {
        const destSopPath = path.join(destSkillDir, 'references', 'sop.md');
        recordWrite(plan, actions, resolvedTarget, destSopPath, sopContent, { bundleRoot: bundle.outputDir });
        written.push('ds-workflow/references/sop.md');
      }
    }

    const noticesPath = path.join(bundle.outputDir, 'THIRD_PARTY_NOTICES.md');
    recordWrite(plan, actions, resolvedTarget, noticesPath, notices, { bundleRoot: bundle.outputDir });
    written.push('THIRD_PARTY_NOTICES.md');

    const nextFiles = [...new Set([...written, MANIFEST_FILENAME])].sort();
    const nextSkills = [...expectedSkillNames].sort();
    const nextPlatforms = [...bundle.adapters].sort();
    cleanupOwnedPaths({
      plan,
      resolvedTarget,
      outputDir: bundle.outputDir,
      previous,
      nextFiles,
      nextSkills,
      prune,
      actions,
      warnings,
    });
    recordWrite(
      plan,
      actions,
      resolvedTarget,
      path.join(bundle.outputDir, MANIFEST_FILENAME),
      renderManifest(nextPlatforms, nextSkills, nextFiles),
      { bundleRoot: bundle.outputDir },
    );
  }

  if (agentsPlatforms.length > 0) {
    const notes = agentsPlatforms
      .map((platform) => readUtf8(path.join(kitRoot, 'adapters', platform, 'entry-note.md')).trim())
      .filter((note, idx, arr) => arr.indexOf(note) === idx);
    const block = `${entryRuleBody}\n${notes.join('\n')}`;
    const agentsPath = path.join(resolvedTarget, 'AGENTS.md');
    const existing = readExistingTargetUtf8(resolvedTarget, agentsPath);
    recordWrite(plan, actions, resolvedTarget, agentsPath, upsertMarkedSection(existing, block));
  }

  if (selectedPlatforms.includes('claude-code')) {
    const note = readUtf8(path.join(kitRoot, 'adapters', 'claude-code', 'entry-note.md')).trim();
    const block = `${entryRuleBody}\n${note}`;
    const claudePath = path.join(resolvedTarget, 'CLAUDE.md');
    const existing = readExistingTargetUtf8(resolvedTarget, claudePath);
    recordWrite(plan, actions, resolvedTarget, claudePath, upsertMarkedSection(existing, block));
  }

  if (selectedPlatforms.includes('cursor')) {
    const frontmatter = readUtf8(path.join(kitRoot, 'adapters', 'cursor', 'rule-frontmatter.yaml')).trim();
    const note = readUtf8(path.join(kitRoot, 'adapters', 'cursor', 'entry-note.md')).trim();
    const cursorRuleContent = `${frontmatter}\n\n${entryRuleBody}\n${note}\n`;
    const cursorRulePath = path.join(resolvedTarget, '.cursor', 'rules', 'ds-workflow.mdc');
    recordWrite(plan, actions, resolvedTarget, cursorRulePath, cursorRuleContent);
  }

  return { skillNames: expectedSkillNames };
}

function uninstallWorkflowKit({
  plan,
  resolvedTarget,
  selectedPlatforms,
  kitRoot,
  upstreamDir,
  actions,
  warnings,
}) {
  const skillSources = discoverSkillSources(kitRoot, upstreamDir);
  const skillNames = skillSources.map((skill) => skill.name);
  const knownOwnedRels = collectKnownOwnedRels(skillSources);
  const removingShared = selectedPlatforms.filter((platform) => SHARED_AGENTS_PLATFORMS.includes(platform));

  if (removingShared.length > 0) {
    const outputDir = path.join(resolvedTarget, '.agents', 'skills');
    const outputDirExisted = fs.existsSync(outputDir);
    const manifest = outputDirExisted ? readManifest(resolvedTarget, outputDir) : null;
    const installed = (manifest?.platforms || []).filter((platform) => SHARED_AGENTS_PLATFORMS.includes(platform));
    const remaining = installed.filter((platform) => !removingShared.includes(platform));
    const actuallyRemoving = removingShared.filter((platform) => installed.includes(platform));

    if (manifest && installed.length === 0) {
      throw new Error(
        `Corrupted kit manifest "${path.join(outputDir, MANIFEST_FILENAME)}": shared bundle must belong to at least one of ${SHARED_AGENTS_PLATFORMS.join(' / ')}.`,
      );
    }

    if (manifest && actuallyRemoving.length === 0) {
      // No-op: requested shared platform is not installed (do not resync a sibling).
    } else if (remaining.length > 0) {
      syncWorkflowKit({
        targetDir: resolvedTarget,
        platforms: remaining,
        dryRun: true,
        updateGitignore: false,
        upstreamDir,
        kitRoot,
        prune: false,
        uninstall: false,
        replaceSharedPlatforms: true,
        plan,
        actions,
        warnings,
        deferApply: true,
      });
    } else {
      if (!manifest && outputDirExisted && removingShared.length < SHARED_AGENTS_PLATFORMS.length) {
        warnings.push(
          `No ${MANIFEST_FILENAME} in .agents/skills; cannot tell whether another shared platform remains. Removed known kit-owned entries and left unrelated skill directories in place.`,
        );
      }
      removeKitOwnedEntries(
        plan,
        resolvedTarget,
        outputDir,
        manifest,
        skillNames,
        knownOwnedRels,
        actions,
        warnings,
      );
      stripEntryFile(plan, resolvedTarget, path.join(resolvedTarget, 'AGENTS.md'), actions);
    }
  }

  if (selectedPlatforms.includes('claude-code')) {
    const outputDir = path.join(resolvedTarget, '.claude', 'skills');
    const manifest = fs.existsSync(outputDir) ? readManifest(resolvedTarget, outputDir) : null;
    removeKitOwnedEntries(
      plan,
      resolvedTarget,
      outputDir,
      manifest,
      skillNames,
      knownOwnedRels,
      actions,
      warnings,
    );
    stripEntryFile(plan, resolvedTarget, path.join(resolvedTarget, 'CLAUDE.md'), actions);
  }

  if (selectedPlatforms.includes('cursor')) {
    const outputDir = path.join(resolvedTarget, '.cursor', 'skills');
    const manifest = fs.existsSync(outputDir) ? readManifest(resolvedTarget, outputDir) : null;
    removeKitOwnedEntries(
      plan,
      resolvedTarget,
      outputDir,
      manifest,
      skillNames,
      knownOwnedRels,
      actions,
      warnings,
    );
    recordUnlink(plan, actions, resolvedTarget, path.join(resolvedTarget, '.cursor', 'rules', 'ds-workflow.mdc'));
  }

  return {
    targetDir: resolvedTarget,
    platforms: selectedPlatforms,
    skills: skillNames,
    uninstalled: true,
    warnings,
    actions,
  };
}

function throwUnusableTarget(resolvedTarget, err) {
  if (err && err.code === 'ENOTDIR') {
    throw new Error(`Target path is a file, not a directory: ${resolvedTarget}`);
  }
  throw new Error(`Target path is not a usable directory: ${resolvedTarget}`);
}

function assertExistingAncestorIsDirectory(resolvedTarget) {
  let current = path.dirname(path.resolve(resolvedTarget));
  for (;;) {
    let st;
    try {
      st = fs.lstatSync(current);
    } catch (err) {
      if (err.code === 'ENOTDIR' || err.code === 'ELOOP') {
        throwUnusableTarget(resolvedTarget, err);
      }
      if (err.code !== 'ENOENT') throw err;
      const parent = path.dirname(current);
      if (parent === current) return;
      current = parent;
      continue;
    }
    if (st.isSymbolicLink()) {
      let real;
      try {
        real = fs.realpathSync(current);
      } catch (err) {
        throwUnusableTarget(resolvedTarget, err);
      }
      const realStat = fs.statSync(real);
      if (!realStat.isDirectory()) {
        throw new Error(`Target path is not a usable directory: ${resolvedTarget}`);
      }
      return;
    }
    if (st.isFile() || !st.isDirectory()) {
      throw new Error(`Target path is a file, not a directory: ${resolvedTarget}`);
    }
    return;
  }
}

function assertTargetDirectory(resolvedTarget) {
  let st;
  try {
    st = fs.lstatSync(resolvedTarget);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'ELOOP') {
      assertExistingAncestorIsDirectory(resolvedTarget);
      return;
    }
    throw err;
  }
  if (st.isSymbolicLink()) {
    let real;
    try {
      real = fs.realpathSync(resolvedTarget);
    } catch (err) {
      throwUnusableTarget(resolvedTarget, err);
    }
    const realStat = fs.statSync(real);
    if (!realStat.isDirectory()) {
      throw new Error(`Target path is a file, not a directory: ${resolvedTarget}`);
    }
    return;
  }
  if (st.isFile() || !st.isDirectory()) {
    throw new Error(`Target path is a file, not a directory: ${resolvedTarget}`);
  }
}

export function syncWorkflowKit({
  targetDir,
  platforms = ALL_PLATFORMS,
  dryRun = false,
  updateGitignore = true,
  upstreamDir = null,
  kitRoot = KIT_ROOT,
  prune = false,
  uninstall = false,
  replaceSharedPlatforms = false,
  plan: existingPlan = null,
  actions: existingActions = null,
  warnings: existingWarnings = null,
  deferApply = false,
} = {}) {
  if (typeof targetDir !== 'string' || targetDir.trim() === '') {
    throw new Error('targetDir is required.');
  }
  if (uninstall && prune) {
    throw new Error(UNINSTALL_PRUNE_ERROR);
  }

  const resolvedTarget = path.resolve(targetDir);
  assertTargetDirectory(resolvedTarget);
  const selectedPlatforms = normalizePlatforms(platforms);
  const actions = existingActions || [];
  const warnings = existingWarnings || [];
  const plan = existingPlan || createMutationPlan();
  if (existingPlan == null) {
    plan.caseInsensitive = isCaseInsensitiveFs(resolvedTarget);
  } else if (plan.caseInsensitive == null) {
    plan.caseInsensitive = isCaseInsensitiveFs(resolvedTarget);
  }

  if (uninstall) {
    const result = uninstallWorkflowKit({
      plan,
      resolvedTarget,
      selectedPlatforms,
      kitRoot,
      upstreamDir,
      actions,
      warnings,
    });
    if (!deferApply) applyPlan(plan, dryRun);
    return { ...result, dryRun };
  }

  const { skillNames } = syncSkillBundles({
    plan,
    resolvedTarget,
    selectedPlatforms,
    kitRoot,
    upstreamDir,
    prune,
    actions,
    warnings,
    replaceSharedPlatforms,
  });

  if (updateGitignore) {
    const gitignorePath = path.join(resolvedTarget, '.gitignore');
    const existing = readExistingTargetUtf8(resolvedTarget, gitignorePath);
    const { changed, content, warning } = ensureGitignoreEntry(existing, '.workflow/');
    if (changed) {
      recordWrite(plan, actions, resolvedTarget, gitignorePath, content);
    } else {
      actions.push({ path: gitignorePath, status: 'unchanged' });
    }
    if (warning) warnings.push(warning);
  }

  if (!deferApply) applyPlan(plan, dryRun);

  return {
    targetDir: resolvedTarget,
    platforms: selectedPlatforms,
    skills: skillNames,
    dryRun,
    uninstalled: false,
    warnings,
    actions,
  };
}

function printHelp() {
  console.log(`Usage: node scripts/sync.mjs --target <dir> [options]

Options:
  --target, -t <dir>          Target project directory (required)
  --platforms, -p <list>      Comma-separated platforms:
                              claude-code, codex, antigravity, cursor
                              (aliases: claude, agy; default: all).
                              Repeatable: -p claude -p cursor.
                              Syncing codex or antigravity keeps the other
                              shared platform already recorded in the manifest.
  --upstream <dir>            Optional path to a local mattpocock/skills clone
                              (default: bundled upstream/mattpocock).
                              LICENSE is read from this directory first.
  --dry-run                   Show planned file changes without writing
  --no-gitignore              Do not add .workflow/ to target .gitignore
  --prune                     Remove kit-owned skills and files recorded in
                              ${MANIFEST_FILENAME} that this sync no longer
                              writes. Never deletes unrelated user skills.
                              With no manifest, unknown directories are left
                              untouched. Cannot be combined with --uninstall.
  --uninstall                 Remove kit-owned skills and marked entry rules
                              (not .gitignore, and not files without markers).
                              Uninstalling only codex or only antigravity
                              re-syncs the shared .agents/skills bundle and
                              AGENTS.md for the platform that remains.
                              Cannot be combined with --prune.
  --help, -h                  Show this help message
`);
}

function platformsFromCli(values) {
  if (values.platforms === undefined) return ALL_PLATFORMS;
  const raw = Array.isArray(values.platforms) ? values.platforms : [values.platforms];
  if (raw.length === 0 || raw.every((item) => String(item).trim() === '')) {
    throw new Error('--platforms must not be empty.');
  }
  return raw;
}

function runCli() {
  const { values } = parseArgs({
    options: {
      target: { type: 'string', short: 't' },
      platforms: { type: 'string', short: 'p', multiple: true },
      upstream: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'no-gitignore': { type: 'boolean', default: false },
      prune: { type: 'boolean', default: false },
      uninstall: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  if (typeof values.target !== 'string' || values.target.trim() === '') {
    console.error('Error: --target <dir> is required.\n');
    printHelp();
    process.exit(1);
  }

  if (values.upstream !== undefined && String(values.upstream).trim() === '') {
    throw new Error('--upstream must not be empty.');
  }

  const result = syncWorkflowKit({
    targetDir: values.target,
    platforms: platformsFromCli(values),
    upstreamDir: values.upstream || null,
    dryRun: values['dry-run'],
    updateGitignore: !values['no-gitignore'],
    prune: values.prune,
    uninstall: values.uninstall,
  });

  const counts = { create: 0, update: 0, unchanged: 0, remove: 0 };
  for (const action of result.actions) {
    counts[action.status] = (counts[action.status] || 0) + 1;
    const rel = path.relative(result.targetDir, action.path);
    const prefix = result.dryRun ? '[dry-run] ' : '';
    console.log(`${prefix}${action.status.padEnd(9)} ${rel}`);
  }
  for (const warning of result.warnings || []) {
    console.warn(`Warning: ${warning}`);
  }

  const verb = result.uninstalled ? 'Uninstalled' : 'Synced';
  console.log(
    `\n${verb} ${result.skills.length} skills for platforms [${result.platforms.join(', ')}] ` +
      `(create: ${counts.create}, update: ${counts.update}, unchanged: ${counts.unchanged}, remove: ${counts.remove})`,
  );
}

function isMainModule() {
  if (!process.argv[1]) return false;
  let invoked;
  let self;
  try {
    invoked = fs.realpathSync(process.argv[1]);
    self = fs.realpathSync(__filename);
  } catch {
    invoked = path.resolve(process.argv[1]);
    self = __filename;
  }
  if (process.platform === 'win32') {
    return invoked.toLowerCase() === self.toLowerCase();
  }
  return invoked === self;
}

if (isMainModule()) {
  try {
    runCli();
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
