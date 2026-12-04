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

// Non-comment, non-negated patterns that ignore the repo-root `.workflow/` tree.
const ROOT_WORKFLOW_IGNORE_PATTERNS = new Set([
  '.workflow',
  '.workflow/',
  '/.workflow',
  '/.workflow/',
  '**/.workflow',
  '**/.workflow/',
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
  if (!input || input.length === 0) {
    return [...ALL_PLATFORMS];
  }
  const raw = Array.isArray(input) ? input : String(input).split(',');
  const result = [];
  for (const item of raw) {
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
  if (typeof rel !== 'string' || rel.length === 0 || path.isAbsolute(rel)) return false;
  const parts = rel.split(/[/\\]/);
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function isSafeSkillName(name) {
  return typeof name === 'string' && name.length > 0 && !name.includes('/') && !name.includes('\\') && name !== '.' && name !== '..';
}

function pathEscapes(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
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

function walkTargetPath(resolvedTarget, targetPath) {
  const root = path.resolve(resolvedTarget);
  const canonicalRoot = canonicalizeExistingRoot(root);
  const abs = path.resolve(targetPath);
  const rel = path.relative(root, abs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Refusing to access path outside target directory: ${abs}`);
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
      let real = null;
      try {
        real = fs.realpathSync(next);
      } catch (err) {
        if (err.code === 'ENOENT') {
          if (isLast) return { missing: false, finalSymlink: true, escapes: false, dangling: true };
          throw new Error(`Refusing to follow broken symlink "${next}".`);
        }
        throw new Error(`Refusing to follow symlink "${next}": ${err.message}`);
      }
      const escapes = pathEscapes(canonicalRoot, real);
      if (isLast) return { missing: false, finalSymlink: true, escapes, real };
      if (escapes) {
        throw new Error(
          `Refusing to follow symlink "${next}" -> "${real}" because it escapes the target directory.`,
        );
      }
      current = real;
      continue;
    }
    current = next;
  }
  return { missing: false, finalSymlink: false, escapes: false };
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
  let hasCoveringIgnore = false;
  let hasWorkflowNegation = false;
  let negationUncoversRoot = false;
  if (!existingContent) {
    return { hasCoveringIgnore, hasWorkflowNegation, negationUncoversRoot };
  }
  for (const line of existingContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('!')) {
      const pattern = trimmed.slice(1).trim();
      if (isWorkflowNegationPattern(pattern)) {
        hasWorkflowNegation = true;
        if (ROOT_WORKFLOW_IGNORE_PATTERNS.has(pattern)) negationUncoversRoot = true;
      }
      continue;
    }
    // Last matching root rule wins: a later ignore covers a root an earlier negation uncovered.
    if (ROOT_WORKFLOW_IGNORE_PATTERNS.has(trimmed)) {
      hasCoveringIgnore = true;
      negationUncoversRoot = false;
    }
  }
  return { hasCoveringIgnore, hasWorkflowNegation, negationUncoversRoot };
}

export function gitignoreHasWorkflowRule(existingContent) {
  const status = classifyGitignore(existingContent);
  return status.hasCoveringIgnore && !status.negationUncoversRoot;
}

function collectFilesRecursive(dirPath, baseDir = dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(fullPath, baseDir));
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
  if (ownStat.isSymbolicLink()) {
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

function resolveUpstreamSkillDir(upstreamRoot, skillName) {
  const candidates = [
    path.join(upstreamRoot, 'skills', skillName),
    path.join(upstreamRoot, 'skills', 'engineering', skillName),
    path.join(upstreamRoot, 'skills', 'productivity', skillName),
    path.join(upstreamRoot, skillName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'SKILL.md'))) {
      return candidate;
    }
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

export function upsertMarkedSection(existingContent, blockBody) {
  const markedBlock = `${START_MARKER}\n${blockBody.trim()}\n${END_MARKER}`;
  if (!existingContent) {
    return `${markedBlock}\n`;
  }

  const startIdx = existingContent.indexOf(START_MARKER);
  const endIdx = existingContent.indexOf(END_MARKER);

  if ((startIdx !== -1 && endIdx === -1) || (startIdx === -1 && endIdx !== -1)) {
    throw new Error(
      `Malformed ds-workflow-kit markers detected (found only one of ${START_MARKER} / ${END_MARKER}).`,
    );
  }
  if (startIdx !== -1 && endIdx < startIdx) {
    throw new Error('Malformed ds-workflow-kit markers detected (end marker precedes start marker).');
  }

  if (startIdx !== -1 && endIdx !== -1) {
    const before = existingContent.slice(0, startIdx);
    const after = existingContent.slice(endIdx + END_MARKER.length);
    return `${before}${markedBlock}${after}`;
  }

  const trimmed = existingContent.replace(/\s+$/, '');
  return `${trimmed}\n\n${markedBlock}\n`;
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

  const prefix = existingContent && !existingContent.endsWith('\n') ? `${existingContent}\n` : existingContent || '';
  const separator = prefix && !prefix.endsWith('\n\n') ? '\n' : '';
  return {
    changed: true,
    content: `${prefix}${separator}# Local workflow scratch files (ds-workflow-kit)\n${entry}\n`,
    warning: null,
  };
}

function readExistingTargetUtf8(resolvedTarget, targetPath) {
  const info = walkTargetPath(resolvedTarget, targetPath);
  if (info.missing) return '';
  if (info.finalSymlink) {
    const why = info.escapes ? ' because it escapes the target directory' : '';
    throw new Error(`Refusing to read through symlink "${targetPath}"${why}.`);
  }
  return readUtf8(targetPath);
}

function writePlannedFile(resolvedTarget, targetPath, content, dryRun, actions) {
  const info = walkTargetPath(resolvedTarget, targetPath);
  if (info.finalSymlink) {
    const why = info.escapes ? ' because it escapes the target directory' : '';
    throw new Error(`Refusing to write through symlink "${targetPath}"${why}.`);
  }

  const existed = !info.missing;
  let current = null;
  if (existed) {
    current = Buffer.isBuffer(content) ? fs.readFileSync(targetPath) : fs.readFileSync(targetPath, 'utf8');
  }
  const same =
    existed &&
    (Buffer.isBuffer(content) ? Buffer.isBuffer(current) && current.equals(content) : current === content);
  const status = !existed ? 'create' : same ? 'unchanged' : 'update';
  actions.push({ path: targetPath, status });

  if (!dryRun && status !== 'unchanged') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (Buffer.isBuffer(content)) fs.writeFileSync(targetPath, content);
    else fs.writeFileSync(targetPath, content, 'utf8');
  }
}

function removePlannedPath(resolvedTarget, targetPath, dryRun, actions) {
  const info = walkTargetPath(resolvedTarget, targetPath);
  if (info.missing) return;
  actions.push({ path: targetPath, status: 'remove' });
  if (dryRun) return;
  if (info.finalSymlink) {
    fs.unlinkSync(targetPath);
    return;
  }
  fs.rmSync(targetPath, { recursive: true, force: true });
}

function stripMarkedSection(existingContent) {
  if (!existingContent) {
    return { changed: false, content: '' };
  }

  const startIdx = existingContent.indexOf(START_MARKER);
  const endIdx = existingContent.indexOf(END_MARKER);

  if (startIdx === -1 && endIdx === -1) {
    return { changed: false, content: existingContent };
  }
  if ((startIdx !== -1 && endIdx === -1) || (startIdx === -1 && endIdx !== -1) || endIdx < startIdx) {
    throw new Error(
      `Malformed ds-workflow-kit markers detected (found only one of ${START_MARKER} / ${END_MARKER}).`,
    );
  }

  const before = existingContent.slice(0, startIdx);
  const after = existingContent.slice(endIdx + END_MARKER.length);
  let content = `${before}${after}`.replace(/\n{3,}/g, '\n\n').replace(/^\s+/, '').replace(/\s+$/, '');
  if (content) content += '\n';
  return { changed: true, content };
}

function buildThirdPartyNotices(kitRoot, upstreamDir) {
  const resolvedUpstream = upstreamDir
    ? path.resolve(upstreamDir)
    : path.join(kitRoot, 'upstream', 'mattpocock');
  const candidates = [
    path.join(resolvedUpstream, 'LICENSE'),
    path.join(kitRoot, 'upstream', 'mattpocock', 'LICENSE'),
  ];
  let license = 'MIT License (see upstream/mattpocock/LICENSE).';
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      license = readUtf8(candidate).trim();
      break;
    }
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
  const info = walkTargetPath(resolvedTarget, manifestPath);
  if (info.missing) return null;
  if (info.finalSymlink) {
    throw new Error(`Refusing to read kit manifest through symlink "${manifestPath}".`);
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return {
      platforms: Array.isArray(parsed.platforms) ? parsed.platforms.filter((item) => typeof item === 'string') : [],
      skills: Array.isArray(parsed.skills) ? parsed.skills.filter((item) => typeof item === 'string') : [],
      files: Array.isArray(parsed.files) ? parsed.files.filter((item) => typeof item === 'string') : [],
    };
  } catch (err) {
    if (err instanceof SyntaxError) return null;
    throw err;
  }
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

function removeKitOwnedEntries(resolvedTarget, outputDir, manifest, skillNames, dryRun, actions, warnings) {
  const skills = new Set(skillNames.filter(isSafeSkillName));
  if (manifest) {
    for (const name of manifest.skills || []) {
      if (isSafeSkillName(name)) skills.add(name);
    }
  }

  if (!manifest) {
    for (const name of [...skills].sort()) {
      removePlannedPath(resolvedTarget, path.join(outputDir, name), dryRun, actions);
    }
    removePlannedPath(resolvedTarget, path.join(outputDir, 'THIRD_PARTY_NOTICES.md'), dryRun, actions);
    removePlannedPath(resolvedTarget, path.join(outputDir, MANIFEST_FILENAME), dryRun, actions);
    return;
  }

  const owned = new Set();
  for (const rel of manifest.files || []) {
    if (isSafeRel(rel)) owned.add(toPosix(rel));
  }
  owned.add('THIRD_PARTY_NOTICES.md');
  owned.add(toPosix(MANIFEST_FILENAME));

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
      removePlannedPath(resolvedTarget, skillDir, dryRun, actions);
      removedSkillDirs.add(name);
      continue;
    }
    const leftovers = listFileRels(skillDir, outputDir).filter((rel) => !owned.has(rel));
    if (leftovers.length === 0) {
      removePlannedPath(resolvedTarget, skillDir, dryRun, actions);
      removedSkillDirs.add(name);
    } else {
      warnings.push(
        `Uninstall left ${relativeToTarget(resolvedTarget, skillDir)} in place because it still contains files that are not owned by ds-workflow-kit.`,
      );
    }
  }

  for (const rel of [...owned].sort()) {
    const top = rel.split('/')[0];
    if (removedSkillDirs.has(top)) continue;
    removePlannedPath(resolvedTarget, path.join(outputDir, fromPosix(rel)), dryRun, actions);
  }

  if (!dryRun) {
    for (const name of skills) {
      if (removedSkillDirs.has(name)) continue;
      pruneEmptySubdirectories(path.join(outputDir, name));
    }
  }
}

function stripEntryFile(resolvedTarget, filePath, dryRun, actions) {
  const info = walkTargetPath(resolvedTarget, filePath);
  if (info.missing) return;
  if (info.finalSymlink) {
    throw new Error(`Refusing to modify symlink at "${filePath}".`);
  }
  const { changed, content } = stripMarkedSection(readUtf8(filePath));
  if (!changed) return;
  if (!content.trim()) {
    removePlannedPath(resolvedTarget, filePath, dryRun, actions);
  } else {
    writePlannedFile(resolvedTarget, filePath, content, dryRun, actions);
  }
}

function cleanupOwnedPaths({
  resolvedTarget,
  outputDir,
  previous,
  nextFiles,
  nextSkills,
  prune,
  dryRun,
  actions,
  warnings,
}) {
  if (!previous) return;
  const nextSet = new Set(nextFiles);
  for (const rel of previous.files || []) {
    if (!isSafeRel(rel) || nextSet.has(rel)) continue;
    removePlannedPath(resolvedTarget, path.join(outputDir, fromPosix(rel)), dryRun, actions);
  }
  if (!prune) return;

  const nextSkillSet = new Set(nextSkills);
  const owned = new Set((previous.files || []).filter(isSafeRel));
  for (const name of previous.skills || []) {
    if (!isSafeSkillName(name) || nextSkillSet.has(name)) continue;
    const skillDir = path.join(outputDir, name);
    let ownStat;
    try {
      ownStat = fs.lstatSync(skillDir);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    if (ownStat.isSymbolicLink()) {
      removePlannedPath(resolvedTarget, skillDir, dryRun, actions);
      continue;
    }
    const leftovers = listFileRels(skillDir, outputDir).filter((rel) => !owned.has(rel) && !nextSet.has(rel));
    if (leftovers.length === 0) {
      removePlannedPath(resolvedTarget, skillDir, dryRun, actions);
    } else {
      warnings.push(
        `Prune left ${relativeToTarget(resolvedTarget, skillDir)} in place because it still contains files that are not owned by ds-workflow-kit.`,
      );
    }
  }
}

function syncSkillBundles({
  resolvedTarget,
  selectedPlatforms,
  dryRun,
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
      const files = collectFilesRecursive(skill.srcDir);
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
          writePlannedFile(resolvedTarget, destPath, rendered, dryRun, actions);
        } else {
          const buf = fs.readFileSync(file.fullPath);
          writePlannedFile(resolvedTarget, destPath, buf, dryRun, actions);
        }
        written.push(toPosix(path.join(skill.name, file.relativePath)));
      }

      if (skill.name === 'ds-workflow') {
        const destSopPath = path.join(destSkillDir, 'references', 'sop.md');
        writePlannedFile(resolvedTarget, destSopPath, sopContent, dryRun, actions);
        written.push('ds-workflow/references/sop.md');
      }
    }

    const noticesPath = path.join(bundle.outputDir, 'THIRD_PARTY_NOTICES.md');
    writePlannedFile(resolvedTarget, noticesPath, notices, dryRun, actions);
    written.push('THIRD_PARTY_NOTICES.md');

    const nextFiles = [...new Set([...written, MANIFEST_FILENAME])].sort();
    const nextSkills = [...expectedSkillNames].sort();
    const nextPlatforms = [...bundle.adapters].sort();
    cleanupOwnedPaths({
      resolvedTarget,
      outputDir: bundle.outputDir,
      previous,
      nextFiles,
      nextSkills,
      prune,
      dryRun,
      actions,
      warnings,
    });
    writePlannedFile(
      resolvedTarget,
      path.join(bundle.outputDir, MANIFEST_FILENAME),
      renderManifest(nextPlatforms, nextSkills, nextFiles),
      dryRun,
      actions,
    );
  }

  if (agentsPlatforms.length > 0) {
    const notes = agentsPlatforms
      .map((platform) => readUtf8(path.join(kitRoot, 'adapters', platform, 'entry-note.md')).trim())
      .filter((note, idx, arr) => arr.indexOf(note) === idx);
    const block = `${entryRuleBody}\n${notes.join('\n')}`;
    const agentsPath = path.join(resolvedTarget, 'AGENTS.md');
    const existing = readExistingTargetUtf8(resolvedTarget, agentsPath);
    writePlannedFile(resolvedTarget, agentsPath, upsertMarkedSection(existing, block), dryRun, actions);
  }

  if (selectedPlatforms.includes('claude-code')) {
    const note = readUtf8(path.join(kitRoot, 'adapters', 'claude-code', 'entry-note.md')).trim();
    const block = `${entryRuleBody}\n${note}`;
    const claudePath = path.join(resolvedTarget, 'CLAUDE.md');
    const existing = readExistingTargetUtf8(resolvedTarget, claudePath);
    writePlannedFile(resolvedTarget, claudePath, upsertMarkedSection(existing, block), dryRun, actions);
  }

  if (selectedPlatforms.includes('cursor')) {
    const frontmatter = readUtf8(path.join(kitRoot, 'adapters', 'cursor', 'rule-frontmatter.yaml')).trim();
    const note = readUtf8(path.join(kitRoot, 'adapters', 'cursor', 'entry-note.md')).trim();
    const cursorRuleContent = `${frontmatter}\n\n${entryRuleBody}\n${note}\n`;
    const cursorRulePath = path.join(resolvedTarget, '.cursor', 'rules', 'ds-workflow.mdc');
    writePlannedFile(resolvedTarget, cursorRulePath, cursorRuleContent, dryRun, actions);
  }

  return { skillNames: expectedSkillNames };
}

function uninstallWorkflowKit({
  resolvedTarget,
  selectedPlatforms,
  dryRun,
  kitRoot,
  upstreamDir,
  actions,
  warnings,
}) {
  const skillSources = discoverSkillSources(kitRoot, upstreamDir);
  const skillNames = skillSources.map((skill) => skill.name);
  const removingShared = selectedPlatforms.filter((platform) => SHARED_AGENTS_PLATFORMS.includes(platform));

  if (removingShared.length > 0) {
    const outputDir = path.join(resolvedTarget, '.agents', 'skills');
    const outputDirExisted = fs.existsSync(outputDir);
    const manifest = outputDirExisted ? readManifest(resolvedTarget, outputDir) : null;
    const installed = (manifest?.platforms || []).filter((platform) => SHARED_AGENTS_PLATFORMS.includes(platform));
    const remaining = installed.filter((platform) => !removingShared.includes(platform));

    if (remaining.length > 0) {
      const resync = syncWorkflowKit({
        targetDir: resolvedTarget,
        platforms: remaining,
        dryRun,
        updateGitignore: false,
        upstreamDir,
        kitRoot,
        prune: false,
        uninstall: false,
        replaceSharedPlatforms: true,
      });
      actions.push(...resync.actions);
      warnings.push(...(resync.warnings || []));
    } else {
      if (!manifest && outputDirExisted && removingShared.length < SHARED_AGENTS_PLATFORMS.length) {
        warnings.push(
          `No ${MANIFEST_FILENAME} in .agents/skills; cannot tell whether another shared platform remains. Removed known kit-owned entries and left unrelated skill directories in place.`,
        );
      }
      removeKitOwnedEntries(resolvedTarget, outputDir, manifest, skillNames, dryRun, actions, warnings);
      stripEntryFile(resolvedTarget, path.join(resolvedTarget, 'AGENTS.md'), dryRun, actions);
    }
  }

  if (selectedPlatforms.includes('claude-code')) {
    const outputDir = path.join(resolvedTarget, '.claude', 'skills');
    const manifest = fs.existsSync(outputDir) ? readManifest(resolvedTarget, outputDir) : null;
    removeKitOwnedEntries(resolvedTarget, outputDir, manifest, skillNames, dryRun, actions, warnings);
    stripEntryFile(resolvedTarget, path.join(resolvedTarget, 'CLAUDE.md'), dryRun, actions);
  }

  if (selectedPlatforms.includes('cursor')) {
    const outputDir = path.join(resolvedTarget, '.cursor', 'skills');
    const manifest = fs.existsSync(outputDir) ? readManifest(resolvedTarget, outputDir) : null;
    removeKitOwnedEntries(resolvedTarget, outputDir, manifest, skillNames, dryRun, actions, warnings);
    removePlannedPath(
      resolvedTarget,
      path.join(resolvedTarget, '.cursor', 'rules', 'ds-workflow.mdc'),
      dryRun,
      actions,
    );
  }

  return {
    targetDir: resolvedTarget,
    platforms: selectedPlatforms,
    skills: skillNames,
    dryRun,
    uninstalled: true,
    warnings,
    actions,
  };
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
}) {
  if (!targetDir) {
    throw new Error('targetDir is required.');
  }
  if (uninstall && prune) {
    throw new Error(UNINSTALL_PRUNE_ERROR);
  }

  const resolvedTarget = path.resolve(targetDir);
  const selectedPlatforms = normalizePlatforms(platforms);
  const actions = [];
  const warnings = [];

  if (uninstall) {
    return uninstallWorkflowKit({
      resolvedTarget,
      selectedPlatforms,
      dryRun,
      kitRoot,
      upstreamDir,
      actions,
      warnings,
    });
  }

  const { skillNames } = syncSkillBundles({
    resolvedTarget,
    selectedPlatforms,
    dryRun,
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
      writePlannedFile(resolvedTarget, gitignorePath, content, dryRun, actions);
    } else {
      actions.push({ path: gitignorePath, status: 'unchanged' });
    }
    if (warning) warnings.push(warning);
  }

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

function runCli() {
  const { values } = parseArgs({
    options: {
      target: { type: 'string', short: 't' },
      platforms: { type: 'string', short: 'p' },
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

  if (!values.target) {
    console.error('Error: --target <dir> is required.\n');
    printHelp();
    process.exit(1);
  }

  const result = syncWorkflowKit({
    targetDir: values.target,
    platforms: values.platforms ? values.platforms.split(',') : ALL_PLATFORMS,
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

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    runCli();
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
