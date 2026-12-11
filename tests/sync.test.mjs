import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_PLATFORMS,
  CURATED_UPSTREAM_SKILLS,
  KIT_ROOT,
  MANIFEST_FILENAME,
  applySkillOverlay,
  gitignoreHasWorkflowRule,
  normalizePlatforms,
  stripMarkedSection,
  syncWorkflowKit,
  upsertMarkedSection,
} from '../scripts/sync.mjs';

const SYNC_SCRIPT = path.join(KIT_ROOT, 'scripts', 'sync.mjs');
const START_MARKER = '<!-- ds-workflow-kit:start -->';
const END_MARKER = '<!-- ds-workflow-kit:end -->';

const EXPECTED_SKILLS = [
  'code-review',
  'diagnosing-bugs',
  'ds-design',
  'ds-plan-review',
  'ds-report',
  'ds-workflow',
  'grill-me',
  'grilling',
  'tdd',
];

function isTmpdirCaseInsensitive() {
  const probeDir = makeTempDir('ds-case-probe-');
  try {
    const upper = path.join(probeDir, 'CaseProbe.txt');
    const lower = path.join(probeDir, 'caseprobe.txt');
    fs.writeFileSync(upper, 'probe\n', 'utf8');
    const upperStat = fs.lstatSync(upper);
    try {
      const lowerStat = fs.lstatSync(lower);
      return upperStat.dev === lowerStat.dev && upperStat.ino === lowerStat.ino;
    } catch {
      return false;
    }
  } finally {
    fs.rmSync(probeDir, { recursive: true, force: true });
  }
}

function makeTempDir(prefix = 'ds-workflow-kit-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function snapshotTree(dir) {
  const out = [];
  function walk(current, rel) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        out.push(`${nextRel} -> ${fs.readlinkSync(full)}`);
        continue;
      }
      if (entry.isDirectory()) walk(full, nextRel);
      else {
        const hash = createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        out.push(`${nextRel} sha256:${hash}`);
      }
    }
  }
  walk(dir, '');
  return out;
}

function assertNoAncestorDescendantRemovals(paths) {
  for (let i = 0; i < paths.length; i += 1) {
    for (let j = 0; j < paths.length; j += 1) {
      if (i === j) continue;
      const dir = paths[i];
      const other = paths[j];
      const rel = path.relative(dir, other);
      assert.ok(
        rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel),
        `double-reported removal of ${other} under ${dir}`,
      );
    }
  }
}

function assertNoDoubleReportedRemovals(actions) {
  const removed = actions.filter((action) => action.status === 'remove').map((action) => action.path);
  assert.equal(new Set(removed).size, removed.length, `duplicate identical remove paths: ${removed.join(', ')}`);
  assertNoAncestorDescendantRemovals(removed);
  if (process.platform === 'darwin' || process.platform === 'win32') {
    const folded = removed.map((item) => String(item).toLowerCase());
    assert.equal(new Set(folded).size, folded.length, `case-duplicate remove paths: ${removed.join(', ')}`);
    assertNoAncestorDescendantRemovals(folded);
  }
}

function leftoverOwnershipWarnings(result) {
  return (result.warnings || []).filter((warning) => /not owned by ds-workflow-kit/.test(warning));
}

function poisonManifest(manifestPath, extraSkills, extraFiles) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.skills = [...manifest.skills, ...extraSkills];
  manifest.files = [...manifest.files, ...extraFiles];
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function assertCleanTargetError(fn, pattern) {
  assert.throws(fn, (err) => {
    assert.notEqual(err.code, 'ENOTDIR');
    assert.notEqual(err.code, 'ELOOP');
    assert.match(err.message, pattern);
    assert.doesNotMatch(err.message, /\bENOTDIR\b|\bELOOP\b/);
    return true;
  });
}

function copyUpstreamFixture() {
  const dest = makeTempDir('ds-upstream-');
  fs.cpSync(path.join(KIT_ROOT, 'upstream', 'mattpocock'), dest, { recursive: true });
  return dest;
}

function runSyncCli(args, extra = {}) {
  return spawnSync(process.execPath, [SYNC_SCRIPT, ...args], {
    encoding: 'utf8',
    ...extra,
  });
}

function assertMarkdownLinksResolve(rootDir) {
  const files = [];
  const stack = [rootDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full);
    }
  }
  const linkRe = /\[[^\]]*\]\(([^)\s]+)\)/g;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /<!--\s*ADAPTER:/, `unresolved adapter in ${file}`);
    for (const match of text.matchAll(linkRe)) {
      let href = match[1].trim();
      if (href.startsWith('<') && href.endsWith('>')) href = href.slice(1, -1);
      if (!href || href.startsWith('#') || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:')) {
        continue;
      }
      if (href.includes('<') || href.includes('>')) continue;
      const filePart = href.split('#')[0];
      if (!filePart) continue;
      const resolved = path.resolve(path.dirname(file), filePart);
      assert.equal(fs.existsSync(resolved), true, `broken link ${href} in ${file}`);
    }
  }
}

test('normalizePlatforms supports aliases and rejects invalid values', () => {
  assert.deepEqual(normalizePlatforms('claude,agy,codex,cursor'), [
    'claude-code',
    'antigravity',
    'codex',
    'cursor',
  ]);
  assert.deepEqual(normalizePlatforms([]), ALL_PLATFORMS);
  assert.throws(() => normalizePlatforms('unknown-tool'), /Unknown platform/);
  assert.throws(() => normalizePlatforms(''), /At least one valid platform/);
});

test('applySkillOverlay inserts overlay right after frontmatter', () => {
  const skillMd = '---\nname: sample\ndescription: test\n---\n\n# Body\nHello';
  const rendered = applySkillOverlay(skillMd, '## Workflow Governance\nRule 1');
  assert.match(rendered, /^---\nname: sample\ndescription: test\n---\n## Workflow Governance\nRule 1\n\n# Body\nHello$/);
});

test('full 4-platform sync installs 9 skills, injects overlays/adapters, copies SOP, and updates entry files', () => {
  const targetDir = makeTempDir();
  try {
    const result = syncWorkflowKit({ targetDir });
    assert.deepEqual(result.skills, EXPECTED_SKILLS);
    assert.equal(result.skills.length, 9);
    assert.equal(CURATED_UPSTREAM_SKILLS.length, 5);
    assert.equal(result.warnings.length, 0);

    for (const bundleRel of ['.agents/skills', '.claude/skills', '.cursor/skills']) {
      const bundleDir = path.join(targetDir, bundleRel);
      assert.ok(fs.existsSync(path.join(bundleDir, 'THIRD_PARTY_NOTICES.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, MANIFEST_FILENAME)));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-workflow', 'references', 'sop.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-workflow', 'references', 'journal-template.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-design', 'references', 'design-template.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-plan-review', 'SKILL.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-report', 'references', 'report-template.md')));

      const planReview = fs.readFileSync(path.join(bundleDir, 'ds-plan-review', 'SKILL.md'), 'utf8');
      assert.match(planReview, /Stage 3: Plan Review/);
      assert.doesNotMatch(planReview, /<!--\s*ADAPTER:/);

      const codeReview = fs.readFileSync(path.join(bundleDir, 'code-review', 'SKILL.md'), 'utf8');
      assert.match(codeReview, /Workflow Governance \(`ds-workflow-kit`\)/);
      assert.doesNotMatch(codeReview, /<!--\s*ADAPTER:/);

      const tdd = fs.readFileSync(path.join(bundleDir, 'tdd', 'SKILL.md'), 'utf8');
      assert.match(tdd, /Workflow Governance \(`ds-workflow-kit`\)/);

      const diagnosing = fs.readFileSync(path.join(bundleDir, 'diagnosing-bugs', 'SKILL.md'), 'utf8');
      assert.match(diagnosing, /Workflow Governance \(`ds-workflow-kit`\)/);
    }

    // Platform-specific adapter injection
    const claudeReview = fs.readFileSync(path.join(targetDir, '.claude/skills/code-review/SKILL.md'), 'utf8');
    assert.match(claudeReview, /Claude Code 派發方式/);
    assert.doesNotMatch(claudeReview, /Cursor 派發方式/);

    const agentsReview = fs.readFileSync(path.join(targetDir, '.agents/skills/code-review/SKILL.md'), 'utf8');
    assert.match(agentsReview, /Codex 派發方式/);
    assert.match(agentsReview, /Antigravity 派發方式/);

    const claudePlanReview = fs.readFileSync(path.join(targetDir, '.claude/skills/ds-plan-review/SKILL.md'), 'utf8');
    assert.match(claudePlanReview, /#### Claude Code 派發方式/);
    assert.doesNotMatch(claudePlanReview, /Cursor 派發方式/);

    const agentsPlanReview = fs.readFileSync(path.join(targetDir, '.agents/skills/ds-plan-review/SKILL.md'), 'utf8');
    assert.match(agentsPlanReview, /#### Codex 派發方式/);
    assert.match(agentsPlanReview, /#### Antigravity 派發方式/);

    const cursorPlanReview = fs.readFileSync(path.join(targetDir, '.cursor/skills/ds-plan-review/SKILL.md'), 'utf8');
    assert.match(cursorPlanReview, /#### Cursor 派發方式/);
    assert.doesNotMatch(cursorPlanReview, /Claude Code 派發方式/);

    // Entry files & .gitignore
    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /<!-- ds-workflow-kit:start -->/);
    assert.match(agentsMd, /ds-workflow/);
    assert.match(agentsMd, /One-shot/);
    assert.match(agentsMd, /<skills-dir>\/ds-workflow\/references\/journal-template\.md/);
    assert.match(agentsMd, /\[待本人補充/);

    const claudeMd = fs.readFileSync(path.join(targetDir, 'CLAUDE.md'), 'utf8');
    assert.match(claudeMd, /<!-- ds-workflow-kit:start -->/);

    const cursorRule = fs.readFileSync(path.join(targetDir, '.cursor/rules/ds-workflow.mdc'), 'utf8');
    assert.match(cursorRule, /alwaysApply: true/);
    assert.match(cursorRule, /ds-workflow/);

    const gitignore = fs.readFileSync(path.join(targetDir, '.gitignore'), 'utf8');
    assert.ok(gitignoreHasWorkflowRule(gitignore));

    // Second run is strictly idempotent
    const second = syncWorkflowKit({ targetDir });
    assert.ok(second.actions.every((a) => a.status === 'unchanged'));
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('upsertMarkedSection preserves user content outside markers', () => {
  const initial = '# Project Notes\nKeep me.\n';
  const inserted = upsertMarkedSection(initial, 'Block v1');
  assert.match(inserted, /^# Project Notes\nKeep me\.\n\n<!-- ds-workflow-kit:start -->\nBlock v1\n<!-- ds-workflow-kit:end -->\n$/);

  const updated = upsertMarkedSection(inserted, 'Block v2');
  assert.match(updated, /Keep me\./);
  assert.match(updated, /Block v2/);
  assert.doesNotMatch(updated, /Block v1/);
});

test('shared .agents/skills keeps sibling platform on sync and partial uninstall', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['codex'] });
    syncWorkflowKit({ targetDir, platforms: ['antigravity'] });

    const manifest = JSON.parse(
      fs.readFileSync(path.join(targetDir, '.agents/skills', MANIFEST_FILENAME), 'utf8'),
    );
    assert.deepEqual(manifest.platforms, ['antigravity', 'codex']);

    // Uninstall only codex -> antigravity remains
    syncWorkflowKit({ targetDir, platforms: ['codex'], uninstall: true });
    const remainingManifest = JSON.parse(
      fs.readFileSync(path.join(targetDir, '.agents/skills', MANIFEST_FILENAME), 'utf8'),
    );
    assert.deepEqual(remainingManifest.platforms, ['antigravity']);
    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /Antigravity Skills 位置/);
    assert.doesNotMatch(agentsMd, /Codex Skills 位置/);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('gitignore negation rule is respected with warning', () => {
  const targetDir = makeTempDir();
  try {
    fs.writeFileSync(path.join(targetDir, '.gitignore'), '.workflow/\n!.workflow/\n', 'utf8');
    const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /negation rule/);
    assert.equal(fs.readFileSync(path.join(targetDir, '.gitignore'), 'utf8'), '.workflow/\n!.workflow/\n');
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('--prune and --uninstall protect user-owned skills and reject combined flags', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });

    // Create an unrelated user skill and a stale kit-owned skill in manifest
    const userSkillDir = path.join(targetDir, '.claude/skills/my-custom-skill');
    fs.mkdirSync(userSkillDir, { recursive: true });
    fs.writeFileSync(path.join(userSkillDir, 'SKILL.md'), '# User Skill\n', 'utf8');

    const staleDir = path.join(targetDir, '.claude/skills/stale-kit-skill');
    fs.mkdirSync(staleDir, { recursive: true });
    fs.writeFileSync(path.join(staleDir, 'SKILL.md'), '# Stale\n', 'utf8');

    const manifestPath = path.join(targetDir, '.claude/skills', MANIFEST_FILENAME);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.skills.push('stale-kit-skill');
    manifest.files.push('stale-kit-skill/SKILL.md');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

    // Prune deletes stale-kit-skill, keeps my-custom-skill
    syncWorkflowKit({ targetDir, platforms: ['claude-code'], prune: true });
    assert.equal(fs.existsSync(staleDir), false);
    assert.equal(fs.existsSync(userSkillDir), true);

    // Combined --uninstall and --prune fails
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], prune: true, uninstall: true }),
      /Cannot combine --uninstall with --prune/,
    );

    // Uninstall removes kit skills & CLAUDE.md block, preserves user skill and .gitignore
    fs.writeFileSync(
      path.join(targetDir, 'CLAUDE.md'),
      '# Custom Header\n\n' + fs.readFileSync(path.join(targetDir, 'CLAUDE.md'), 'utf8'),
      'utf8',
    );
    syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assert.equal(fs.existsSync(path.join(targetDir, '.claude/skills/ds-workflow')), false);
    assert.equal(fs.existsSync(userSkillDir), true);
    assert.equal(fs.readFileSync(path.join(targetDir, 'CLAUDE.md'), 'utf8'), '# Custom Header\n');
    assert.equal(fs.existsSync(path.join(targetDir, '.gitignore')), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('--dry-run writes nothing to disk', () => {
  const targetDir = makeTempDir();
  try {
    const result = syncWorkflowKit({ targetDir, dryRun: true });
    assert.ok(result.actions.length > 0);
    assert.deepEqual(fs.readdirSync(targetDir), []);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('intra-target intermediate symlink cannot overwrite or delete outside the bundle', () => {
  const targetDir = makeTempDir();
  const outsideDir = makeTempDir('ds-outside-');
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    fs.writeFileSync(path.join(outsideDir, 'SECRET'), 'do-not-touch\n', 'utf8');
    const tddDir = path.join(targetDir, '.claude/skills/tdd');
    fs.rmSync(tddDir, { recursive: true, force: true });
    fs.symlinkSync(outsideDir, tddDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'] }),
      /intermediate symlink/,
    );
    assert.equal(fs.existsSync(path.join(outsideDir, 'SKILL.md')), false);
    assert.equal(fs.readFileSync(path.join(outsideDir, 'SECRET'), 'utf8'), 'do-not-touch\n');
    assert.equal(fs.lstatSync(tddDir).isSymbolicLink(), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }
});

test('escaping and dangling kit-owned symlinks are refused on write and unlinked on uninstall/prune', () => {
  const targetDir = makeTempDir();
  const outsideDir = makeTempDir('ds-escape-');
  const danglingTarget = makeTempDir();
  const pruneDir = makeTempDir();
  try {
    const outsideFile = path.join(outsideDir, 'host.txt');
    fs.writeFileSync(outsideFile, 'host-secret\n', 'utf8');
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const notices = path.join(targetDir, '.claude/skills/THIRD_PARTY_NOTICES.md');
    fs.rmSync(notices);
    fs.symlinkSync(outsideFile, notices);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'] }),
      /symlink/,
    );
    assert.equal(fs.readFileSync(outsideFile, 'utf8'), 'host-secret\n');

    const uninstallResult = syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assert.ok(uninstallResult.actions.some((action) => action.path === notices && action.status === 'remove'));
    assert.equal(fs.existsSync(notices), false);
    assert.equal(fs.readFileSync(outsideFile, 'utf8'), 'host-secret\n');

    fs.writeFileSync(path.join(danglingTarget, 'CLAUDE.md'), 'keep\n', 'utf8');
    fs.symlinkSync(path.join(danglingTarget, 'missing.md'), path.join(danglingTarget, '.gitignore'));
    assert.throws(
      () => syncWorkflowKit({ targetDir: danglingTarget, platforms: ['claude-code'] }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(danglingTarget).sort(), ['.gitignore', 'CLAUDE.md']);
    assert.equal(fs.readFileSync(path.join(danglingTarget, 'CLAUDE.md'), 'utf8'), 'keep\n');

    syncWorkflowKit({ targetDir: pruneDir, platforms: ['claude-code'] });
    const staleLink = path.join(pruneDir, '.claude/skills/tdd/old.md');
    fs.symlinkSync(path.join(pruneDir, 'missing-old.md'), staleLink);
    const manifestPath = path.join(pruneDir, '.claude/skills', MANIFEST_FILENAME);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.files.push('tdd/old.md');
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    syncWorkflowKit({ targetDir: pruneDir, platforms: ['claude-code'], prune: true });
    assert.throws(() => fs.lstatSync(staleLink), { code: 'ENOENT' });
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
    fs.rmSync(danglingTarget, { recursive: true, force: true });
    fs.rmSync(pruneDir, { recursive: true, force: true });
  }
});

test('--upstream refuses symlinked LICENSE, skill dir, and SKILL.md', () => {
  const targetDir = makeTempDir();
  const licenseUpstream = copyUpstreamFixture();
  const skillDirUpstream = copyUpstreamFixture();
  const skillMdUpstream = copyUpstreamFixture();
  try {
    fs.rmSync(path.join(licenseUpstream, 'LICENSE'));
    fs.symlinkSync('/etc/passwd', path.join(licenseUpstream, 'LICENSE'));
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: licenseUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);

    const tddDir = path.join(skillDirUpstream, 'skills', 'tdd');
    const tddBackup = `${tddDir}.bak`;
    fs.renameSync(tddDir, tddBackup);
    fs.symlinkSync(tddBackup, tddDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: skillDirUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);

    const skillMd = path.join(skillMdUpstream, 'skills', 'tdd', 'SKILL.md');
    fs.rmSync(skillMd);
    fs.symlinkSync('/etc/passwd', skillMd);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: skillMdUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(licenseUpstream, { recursive: true, force: true });
    fs.rmSync(skillDirUpstream, { recursive: true, force: true });
    fs.rmSync(skillMdUpstream, { recursive: true, force: true });
  }
});

test('poisoned manifest paths are rejected and never delete dirs or freshly written files', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const manifestPath = path.join(targetDir, '.claude/skills', MANIFEST_FILENAME);
    const skillFile = path.join(targetDir, '.claude/skills/tdd/SKILL.md');
    const original = fs.readFileSync(skillFile, 'utf8');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    for (const poisoned of ['evil-dir', '../outside.txt', '/etc/passwd', 'tdd\\SKILL.md']) {
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ ...manifest, files: [...manifest.files, poisoned] }, null, 2),
        'utf8',
      );
      assert.throws(
        () => syncWorkflowKit({ targetDir, platforms: ['claude-code'] }),
        /Corrupted kit manifest|invalid path/,
      );
      assert.equal(fs.readFileSync(skillFile, 'utf8'), original);
      assert.equal(fs.lstatSync(path.join(targetDir, '.claude/skills/tdd')).isDirectory(), true);
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('corrupted JSON manifest throws on sync, prune, and uninstall', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const manifestPath = path.join(targetDir, '.claude/skills', MANIFEST_FILENAME);
    fs.writeFileSync(manifestPath, '{ not-json', 'utf8');
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'] }),
      /Corrupted kit manifest/,
    );
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], prune: true }),
      /Corrupted kit manifest/,
    );
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true }),
      /Corrupted kit manifest/,
    );
    assert.equal(fs.existsSync(path.join(targetDir, '.claude/skills/ds-workflow/SKILL.md')), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('missing manifest on uninstall preserves unrecognized user files', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const userFile = path.join(targetDir, '.claude/skills/ds-workflow/user-notes.md');
    fs.writeFileSync(userFile, '# mine\n', 'utf8');
    fs.rmSync(path.join(targetDir, '.claude/skills', MANIFEST_FILENAME));
    const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assert.equal(fs.existsSync(userFile), true);
    assert.equal(fs.readFileSync(userFile, 'utf8'), '# mine\n');
    assert.ok(result.warnings.some((warning) => /preserve unrecognized files|not owned by ds-workflow-kit/.test(warning)));
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('mid-sync and mid-uninstall validation errors leave the target unmodified', () => {
  const targetDir = makeTempDir();
  try {
    fs.writeFileSync(path.join(targetDir, 'CLAUDE.md'), `${START_MARKER}\norphan start\n`, 'utf8');
    const before = snapshotTree(targetDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'] }),
      /found only one/,
    );
    assert.deepEqual(snapshotTree(targetDir), before);

    const uninstallDir = makeTempDir();
    try {
      syncWorkflowKit({ targetDir: uninstallDir, platforms: ['claude-code'] });
      fs.writeFileSync(path.join(uninstallDir, 'CLAUDE.md'), `${START_MARKER}\norphan start\n`, 'utf8');
      const beforeUninstall = snapshotTree(uninstallDir);
      assert.throws(
        () => syncWorkflowKit({ targetDir: uninstallDir, platforms: ['claude-code'], uninstall: true }),
        /found only one/,
      );
      assert.deepEqual(snapshotTree(uninstallDir), beforeUninstall);
    } finally {
      fs.rmSync(uninstallDir, { recursive: true, force: true });
    }

    const gitignoreDir = makeTempDir();
    try {
      fs.symlinkSync('/tmp/ds-workflow-kit-gitignore-outside', path.join(gitignoreDir, '.gitignore'));
      const beforeGitignore = snapshotTree(gitignoreDir);
      assert.throws(
        () => syncWorkflowKit({ targetDir: gitignoreDir, platforms: ['claude-code'] }),
        /symlink/,
      );
      assert.deepEqual(snapshotTree(gitignoreDir), beforeGitignore);
    } finally {
      fs.rmSync(gitignoreDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('marker helpers reject duplicates, reversed markers, and preserve unrelated spacing', () => {
  assert.throws(
    () => upsertMarkedSection(`${START_MARKER}\nbody\n${END_MARKER}\n${START_MARKER}\n`, 'x'),
    /duplicate/,
  );
  assert.throws(
    () => stripMarkedSection(`${START_MARKER}\nonly start\n`),
    /found only one/,
  );
  try {
    stripMarkedSection(`${END_MARKER}\n${START_MARKER}\n`);
    assert.fail('expected reversed markers to throw');
  } catch (err) {
    assert.match(err.message, /end marker precedes start marker/);
    assert.doesNotMatch(err.message, /found only one/);
  }

  const clean = upsertMarkedSection('   \n  \n', 'Block v1');
  assert.equal(clean, `${START_MARKER}\nBlock v1\n${END_MARKER}\n`);

  const crlf = `keep\r\n\r\nthis blank\r\n${START_MARKER}\nblock\n${END_MARKER}\r\n\r\nmore\r\n`;
  const stripped = stripMarkedSection(crlf);
  assert.equal(stripped.changed, true);
  assert.equal(stripped.content, 'keep\r\n\r\nthis blank\r\n\r\nmore\r\n');

  const emptied = stripMarkedSection(`${START_MARKER}\nblock\n${END_MARKER}\n`);
  assert.equal(emptied.content, '');

  const crlfUpsert = upsertMarkedSection('keep\r\nmore\r\n', 'Block');
  assert.equal(
    crlfUpsert,
    `keep\r\nmore\r\n\r\n${START_MARKER}\r\nBlock\r\n${END_MARKER}\r\n`,
  );

  const trailingSpaces = stripMarkedSection(`${START_MARKER}\nblock\n${END_MARKER}  \nkeep\n`);
  assert.equal(trailingSpaces.content, 'keep\n');

  const inlineProse = `See ${START_MARKER} in the docs and keep going.\n`;
  const withInline = upsertMarkedSection(inlineProse, 'Block v1');
  assert.match(withInline, /See <!-- ds-workflow-kit:start --> in the docs/);
  assert.match(withInline, /Block v1/);
  assert.doesNotMatch(withInline, /duplicate/);
});

test('uninstall deletes an entry file that only contained the kit block', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assert.equal(fs.existsSync(path.join(targetDir, 'CLAUDE.md')), false);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('CLI subprocess flags and entrypoint', () => {
  const targetDir = makeTempDir();
  const fileTarget = path.join(makeTempDir(), 'not-a-dir.txt');
  const linkDir = makeTempDir();
  try {
    const help = runSyncCli(['--help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Usage: node scripts\/sync\.mjs/);

    const missingTarget = runSyncCli([]);
    assert.equal(missingTarget.status, 1);
    assert.match(missingTarget.stderr, /--target/);

    const emptyPlatforms = runSyncCli(['--target', targetDir, '--platforms', '']);
    assert.equal(emptyPlatforms.status, 1);
    assert.match(emptyPlatforms.stderr, /--platforms must not be empty/);

    const emptyUpstream = runSyncCli(['--target', targetDir, '--upstream', '']);
    assert.equal(emptyUpstream.status, 1);
    assert.match(emptyUpstream.stderr, /--upstream must not be empty/);

    const repeated = runSyncCli(['--target', targetDir, '-p', 'claude', '-p', 'cursor', '--dry-run']);
    assert.equal(repeated.status, 0, repeated.stderr);
    assert.match(repeated.stdout, /claude-code/);
    assert.match(repeated.stdout, /cursor/);
    assert.deepEqual(fs.readdirSync(targetDir), []);

    fs.writeFileSync(fileTarget, 'plain file\n', 'utf8');
    const fileCli = runSyncCli(['--target', fileTarget, '--dry-run']);
    assert.equal(fileCli.status, 1);
    assert.match(fileCli.stderr, /not a directory/);

    const link = path.join(linkDir, 'sync-link.mjs');
    fs.symlinkSync(SYNC_SCRIPT, link);
    const linked = spawnSync(process.execPath, [link, '--help'], { encoding: 'utf8' });
    assert.equal(linked.status, 0, linked.stderr);
    assert.match(linked.stdout, /Usage: node scripts\/sync\.mjs/);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(path.dirname(fileTarget), { recursive: true, force: true });
    fs.rmSync(linkDir, { recursive: true, force: true });
  }
});

test('uninstalling an uninstalled shared platform is a no-op', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['antigravity'] });
    const agentsDir = path.join(targetDir, '.agents/skills');
    const agentsMd = path.join(targetDir, 'AGENTS.md');
    const beforeSkills = snapshotTree(agentsDir);
    const beforeAgents = fs.readFileSync(agentsMd, 'utf8');
    const result = syncWorkflowKit({ targetDir, platforms: ['codex'], uninstall: true });
    assert.deepEqual(snapshotTree(agentsDir), beforeSkills);
    assert.equal(fs.readFileSync(agentsMd, 'utf8'), beforeAgents);
    assert.deepEqual(result.actions, []);
    assert.deepEqual(result.warnings, []);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('gitignore leading space, child negation, CRLF, and --no-gitignore', () => {
  const targetDir = makeTempDir();
  try {
    assert.equal(gitignoreHasWorkflowRule(' .workflow/\n'), false);
    fs.writeFileSync(path.join(targetDir, '.gitignore'), ' .workflow/\n', 'utf8');
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const withLeading = fs.readFileSync(path.join(targetDir, '.gitignore'), 'utf8');
    assert.match(withLeading, /^ \.workflow\//m);
    assert.match(withLeading, /^\.workflow\/$/m);

    const childNegationDir = makeTempDir();
    try {
      fs.writeFileSync(path.join(childNegationDir, '.gitignore'), '.workflow/\n!.workflow/*\n', 'utf8');
      const childResult = syncWorkflowKit({ targetDir: childNegationDir, platforms: ['claude-code'] });
      assert.equal(childResult.warnings.length, 0);
      assert.equal(fs.readFileSync(path.join(childNegationDir, '.gitignore'), 'utf8'), '.workflow/\n!.workflow/*\n');
    } finally {
      fs.rmSync(childNegationDir, { recursive: true, force: true });
    }

    const laterIgnoreDir = makeTempDir();
    try {
      fs.writeFileSync(path.join(laterIgnoreDir, '.gitignore'), '!.workflow/\n.workflow/\n', 'utf8');
      const later = syncWorkflowKit({ targetDir: laterIgnoreDir, platforms: ['claude-code'] });
      assert.equal(later.warnings.length, 0);
      assert.equal(fs.readFileSync(path.join(laterIgnoreDir, '.gitignore'), 'utf8'), '!.workflow/\n.workflow/\n');
    } finally {
      fs.rmSync(laterIgnoreDir, { recursive: true, force: true });
    }

    const crlfDir = makeTempDir();
    try {
      fs.writeFileSync(path.join(crlfDir, '.gitignore'), 'keep\r\n\r\n', 'utf8');
      syncWorkflowKit({ targetDir: crlfDir, platforms: ['claude-code'] });
      const crlf = fs.readFileSync(path.join(crlfDir, '.gitignore'), 'utf8');
      assert.match(crlf, /keep\r\n\r\n# Local workflow scratch files \(ds-workflow-kit\)\r\n\.workflow\/\r\n/);
    } finally {
      fs.rmSync(crlfDir, { recursive: true, force: true });
    }

    const noIgnoreDir = makeTempDir();
    try {
      const noIgnore = syncWorkflowKit({ targetDir: noIgnoreDir, platforms: ['claude-code'], updateGitignore: false });
      assert.equal(fs.existsSync(path.join(noIgnoreDir, '.gitignore')), false);
      assert.ok(!noIgnore.actions.some((action) => action.path.endsWith('.gitignore')));
    } finally {
      fs.rmSync(noIgnoreDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('rendered skills have intact links, overlays, adapters, and openai.yaml', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir });
    for (const bundleRel of ['.agents/skills', '.claude/skills', '.cursor/skills']) {
      const bundleDir = path.join(targetDir, bundleRel);
      assertMarkdownLinksResolve(bundleDir);
      for (const skill of EXPECTED_SKILLS) {
        assert.ok(fs.existsSync(path.join(bundleDir, skill, 'SKILL.md')));
      }
      const grilling = fs.readFileSync(path.join(bundleDir, 'grilling', 'SKILL.md'), 'utf8');
      assert.match(grilling, /Workflow Governance \(`ds-workflow-kit`\)/);
      assert.match(grilling, /ds-design/);

      const tdd = fs.readFileSync(path.join(bundleDir, 'tdd', 'SKILL.md'), 'utf8');
      assert.match(tdd, /忽略上游 `codebase-design`/);
      assert.match(tdd, /ds-design/);

      const review = fs.readFileSync(path.join(bundleDir, 'code-review', 'SKILL.md'), 'utf8');
      assert.match(review, /Independent Review: Skipped \(Lab 輕量自審\)/);
      assert.match(review, /資料結構安全清單/);
      assert.match(review, /Fowler smell/);
      assert.match(review, /上一輪 Blocker 清單/);
      assert.match(review, /作業禁用函式庫規則（若有）/);
      assert.match(review, /\.workflow\/<task-slug>\/design\.md/);
      assert.match(review, /journal\.md/);
      assert.match(review, /覆蓋上游「empty diff must fail」/);
      assert.match(review, /不要.*因空 diff 失敗/);
      assert.doesNotMatch(review, /(?<!#)### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);
      assert.match(review, /#### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);

      const planReview = fs.readFileSync(path.join(bundleDir, 'ds-plan-review', 'SKILL.md'), 'utf8');
      assert.match(planReview, /Independent Plan Review: Skipped \(Lab 輕量自審\)/);
      assert.match(planReview, /作業禁用函式庫規則（若有）/);
      assert.match(planReview, /最多 2 輪上限/);
      assert.match(planReview, /One-shot 模式/);
      assert.doesNotMatch(planReview, /<!--\s*ADAPTER:/);
      assert.doesNotMatch(planReview, /(?<!#)### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);
      assert.match(planReview, /#### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);

      const report = fs.readFileSync(path.join(bundleDir, 'ds-report', 'SKILL.md'), 'utf8');
      assert.match(report, /\[待本人補充/);
      assert.match(report, /One-shot 模式/);
      assert.doesNotMatch(report, /\[待填寫/);
      const reportTemplate = fs.readFileSync(
        path.join(bundleDir, 'ds-report', 'references', 'report-template.md'),
        'utf8',
      );
      assert.match(reportTemplate, /\[待本人補充/);
      assert.match(reportTemplate, /One-shot/);
      assert.doesNotMatch(reportTemplate, /\[待填寫/);
      const sop = fs.readFileSync(path.join(bundleDir, 'ds-workflow', 'references', 'sop.md'), 'utf8');
      assert.match(sop, /Project 必寫，Lab 免寫/);
      assert.match(sop, /\[待本人補充/);
      assert.match(sop, /One-shot/);

      for (const core of ['ds-workflow', 'ds-design', 'ds-plan-review', 'ds-report']) {
        const yaml = fs.readFileSync(path.join(bundleDir, core, 'agents', 'openai.yaml'), 'utf8');
        assert.match(yaml, /interface:/);
        assert.match(yaml, /display_name:/);
        assert.match(yaml, /short_description:/);
      }
    }

    const agentsReview = fs.readFileSync(path.join(targetDir, '.agents/skills/code-review/SKILL.md'), 'utf8');
    assert.match(agentsReview, /作業禁用函式庫規則（若有）/);
    assert.match(agentsReview, /\.workflow\/<task-slug>\/design\.md/);
    assert.match(agentsReview, /全新一對/);
    const claudeReview = fs.readFileSync(path.join(targetDir, '.claude/skills/code-review/SKILL.md'), 'utf8');
    assert.match(claudeReview, /作業禁用函式庫規則（若有）/);
    assert.match(claudeReview, /\.workflow\/<task-slug>\/design\.md/);
    const cursorReview = fs.readFileSync(path.join(targetDir, '.cursor/skills/code-review/SKILL.md'), 'utf8');
    assert.match(cursorReview, /作業禁用函式庫規則（若有）/);
    assert.match(cursorReview, /\.workflow\/<task-slug>\/design\.md/);

    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /<skills-dir>\/ds-workflow\/references\/journal-template\.md/);
    assert.match(agentsMd, /\[待本人補充/);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('case-variant manifest poisoning does not delete freshly synced files', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const bundle = path.join(targetDir, '.claude/skills');
    const skillFile = path.join(bundle, 'tdd', 'SKILL.md');
    const original = fs.readFileSync(skillFile, 'utf8');
    const manifestPath = path.join(bundle, MANIFEST_FILENAME);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.files = [...manifest.files, 'tdd/skill.md', 'TDD/SKILL.md'];
    manifest.skills = [...manifest.skills, 'TDD'];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    assert.equal(fs.readFileSync(skillFile, 'utf8'), original);
    assert.equal(fs.lstatSync(path.join(bundle, 'tdd')).isDirectory(), true);

    poisonManifest(manifestPath, ['TDD'], ['tdd/skill.md', 'TDD/SKILL.md']);
    syncWorkflowKit({ targetDir, platforms: ['claude-code'], prune: true });
    assert.equal(fs.readFileSync(skillFile, 'utf8'), original);
    assert.equal(fs.lstatSync(path.join(bundle, 'tdd')).isDirectory(), true);
    assert.equal(fs.existsSync(skillFile), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('--prune handles stale skill symlink, regular file, leftovers, and no double-reported removals', () => {
  const symlinkDir = makeTempDir();
  const fileDir = makeTempDir();
  const leftoverDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir: symlinkDir, platforms: ['claude-code'] });
    const staleSymlink = path.join(symlinkDir, '.claude/skills/stale-kit-skill');
    fs.mkdirSync(staleSymlink, { recursive: true });
    fs.writeFileSync(path.join(staleSymlink, 'SKILL.md'), '# Stale\n', 'utf8');
    const symlinkManifestPath = path.join(symlinkDir, '.claude/skills', MANIFEST_FILENAME);
    const symlinkManifest = JSON.parse(fs.readFileSync(symlinkManifestPath, 'utf8'));
    symlinkManifest.skills.push('stale-kit-skill');
    symlinkManifest.files.push('stale-kit-skill/SKILL.md');
    fs.writeFileSync(symlinkManifestPath, `${JSON.stringify(symlinkManifest, null, 2)}\n`, 'utf8');
    fs.rmSync(staleSymlink, { recursive: true, force: true });
    fs.symlinkSync(path.join(symlinkDir, 'missing-stale'), staleSymlink);
    const prunedSymlink = syncWorkflowKit({ targetDir: symlinkDir, platforms: ['claude-code'], prune: true });
    assert.throws(() => fs.lstatSync(staleSymlink), { code: 'ENOENT' });
    assert.ok(prunedSymlink.actions.some((action) => action.path === staleSymlink && action.status === 'remove'));
    assertNoDoubleReportedRemovals(prunedSymlink.actions);

    syncWorkflowKit({ targetDir: fileDir, platforms: ['claude-code'] });
    const staleFile = path.join(fileDir, '.claude/skills/stale-kit-skill');
    const fileManifestPath = path.join(fileDir, '.claude/skills', MANIFEST_FILENAME);
    const fileManifest = JSON.parse(fs.readFileSync(fileManifestPath, 'utf8'));
    fileManifest.skills.push('stale-kit-skill');
    fileManifest.files.push('stale-kit-skill/SKILL.md');
    fs.writeFileSync(fileManifestPath, `${JSON.stringify(fileManifest, null, 2)}\n`, 'utf8');
    fs.writeFileSync(staleFile, 'not a directory\n', 'utf8');
    const prunedFile = syncWorkflowKit({ targetDir: fileDir, platforms: ['claude-code'], prune: true });
    assert.equal(fs.existsSync(staleFile), false);
    assert.ok(prunedFile.actions.some((action) => action.path === staleFile && action.status === 'remove'));
    assertNoDoubleReportedRemovals(prunedFile.actions);

    syncWorkflowKit({ targetDir: leftoverDir, platforms: ['claude-code'] });
    const leftoverSkill = path.join(leftoverDir, '.claude/skills/stale-kit-skill');
    fs.mkdirSync(leftoverSkill, { recursive: true });
    fs.writeFileSync(path.join(leftoverSkill, 'SKILL.md'), '# Stale\n', 'utf8');
    fs.writeFileSync(path.join(leftoverSkill, 'user-notes.md'), '# mine\n', 'utf8');
    const leftoverManifestPath = path.join(leftoverDir, '.claude/skills', MANIFEST_FILENAME);
    const leftoverManifest = JSON.parse(fs.readFileSync(leftoverManifestPath, 'utf8'));
    leftoverManifest.skills.push('stale-kit-skill');
    leftoverManifest.files.push('stale-kit-skill/SKILL.md');
    fs.writeFileSync(leftoverManifestPath, `${JSON.stringify(leftoverManifest, null, 2)}\n`, 'utf8');
    const prunedLeftover = syncWorkflowKit({ targetDir: leftoverDir, platforms: ['claude-code'], prune: true });
    assert.equal(fs.existsSync(leftoverSkill), true);
    assert.equal(fs.readFileSync(path.join(leftoverSkill, 'user-notes.md'), 'utf8'), '# mine\n');
    assert.ok(prunedLeftover.warnings.some((warning) => /not owned by ds-workflow-kit/.test(warning)));
    assertNoDoubleReportedRemovals(prunedLeftover.actions);
  } finally {
    fs.rmSync(symlinkDir, { recursive: true, force: true });
    fs.rmSync(fileDir, { recursive: true, force: true });
    fs.rmSync(leftoverDir, { recursive: true, force: true });
  }
});

test('poisoned manifest skills/platforms and directory entry paths throw clean errors', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const manifestPath = path.join(targetDir, '.claude/skills', MANIFEST_FILENAME);
    const originalManifest = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(originalManifest);
    const skillFile = path.join(targetDir, '.claude/skills/tdd/SKILL.md');
    const originalSkill = fs.readFileSync(skillFile, 'utf8');

    const restore = () => fs.writeFileSync(manifestPath, originalManifest, 'utf8');

    for (const skills of [['../outside'], ['foo\0bar'], { not: 'array' }]) {
      fs.writeFileSync(manifestPath, JSON.stringify({ ...parsed, skills }, null, 2), 'utf8');
      for (const extra of [{}, { prune: true }, { uninstall: true }]) {
        assert.throws(
          () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], ...extra }),
          /Corrupted kit manifest/,
        );
      }
      assert.equal(fs.readFileSync(skillFile, 'utf8'), originalSkill);
      restore();
    }

    for (const platforms of [[], ['unknown'], { not: 'array' }]) {
      fs.writeFileSync(manifestPath, JSON.stringify({ ...parsed, platforms }, null, 2), 'utf8');
      for (const extra of [{}, { prune: true }, { uninstall: true }]) {
        assert.throws(
          () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], ...extra }),
          /Corrupted kit manifest/,
        );
      }
      restore();
    }

    const agentsDir = makeTempDir();
    try {
      syncWorkflowKit({ targetDir: agentsDir, platforms: ['codex'] });
      const agentsManifestPath = path.join(agentsDir, '.agents/skills', MANIFEST_FILENAME);
      const agentsManifest = JSON.parse(fs.readFileSync(agentsManifestPath, 'utf8'));
      fs.writeFileSync(
        agentsManifestPath,
        JSON.stringify({ ...agentsManifest, platforms: ['claude-code'] }, null, 2),
        'utf8',
      );
      for (const extra of [{}, { prune: true }, { uninstall: true }]) {
        assert.throws(
          () => syncWorkflowKit({ targetDir: agentsDir, platforms: ['codex'], ...extra }),
          /Corrupted kit manifest/,
        );
      }
    } finally {
      fs.rmSync(agentsDir, { recursive: true, force: true });
    }

    fs.rmSync(manifestPath);
    fs.mkdirSync(manifestPath);
    assert.throws(() => {
      try {
        syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
      } catch (err) {
        assert.doesNotMatch(err.message, /EISDIR/);
        assert.match(err.message, /Corrupted kit manifest|regular file|directory/);
        throw err;
      }
    }, /Corrupted kit manifest|regular file|directory/);
    fs.rmSync(manifestPath, { recursive: true, force: true });
    fs.writeFileSync(manifestPath, originalManifest, 'utf8');

    const agentsMdDir = makeTempDir();
    try {
      syncWorkflowKit({ targetDir: agentsMdDir, platforms: ['codex'] });
      const agentsMd = path.join(agentsMdDir, 'AGENTS.md');
      fs.rmSync(agentsMd);
      fs.mkdirSync(agentsMd);
      assert.throws(() => {
        try {
          syncWorkflowKit({ targetDir: agentsMdDir, platforms: ['codex'] });
        } catch (err) {
          assert.doesNotMatch(String(err.message), /EISDIR/);
          assert.match(err.message, /directory/);
          throw err;
        }
      }, /directory/);
    } finally {
      fs.rmSync(agentsMdDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('--upstream falls through a regular-file skills path and refuses nested skill symlinks', () => {
  const targetDir = makeTempDir();
  const flatUpstream = copyUpstreamFixture();
  const nestedUpstream = copyUpstreamFixture();
  try {
    const skillsDir = path.join(flatUpstream, 'skills');
    const skillsBackup = `${skillsDir}.bak`;
    fs.renameSync(skillsDir, skillsBackup);
    fs.writeFileSync(skillsDir, 'not a directory\n', 'utf8');
    for (const name of CURATED_UPSTREAM_SKILLS) {
      fs.cpSync(path.join(skillsBackup, name), path.join(flatUpstream, name), { recursive: true });
    }
    syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: flatUpstream });
    assert.equal(fs.existsSync(path.join(targetDir, '.claude/skills/tdd/SKILL.md')), true);

    fs.symlinkSync('/etc/passwd', path.join(nestedUpstream, 'skills', 'tdd', 'nested-link.md'));
    const nestedTarget = makeTempDir();
    try {
      assert.throws(
        () => syncWorkflowKit({ targetDir: nestedTarget, platforms: ['claude-code'], upstreamDir: nestedUpstream }),
        /symlink/,
      );
      assert.deepEqual(fs.readdirSync(nestedTarget), []);
    } finally {
      fs.rmSync(nestedTarget, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(flatUpstream, { recursive: true, force: true });
    fs.rmSync(nestedUpstream, { recursive: true, force: true });
  }
});

test('ELOOP self-referencing SKILL.md is unlinked on uninstall', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const tddDir = path.join(targetDir, '.claude/skills/tdd');
    const skillMd = path.join(tddDir, 'SKILL.md');
    fs.writeFileSync(path.join(tddDir, 'user-notes.md'), '# mine\n', 'utf8');
    fs.rmSync(skillMd);
    fs.symlinkSync('SKILL.md', skillMd);
    const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assert.throws(() => fs.lstatSync(skillMd), { code: 'ENOENT' });
    assert.equal(fs.readFileSync(path.join(tddDir, 'user-notes.md'), 'utf8'), '# mine\n');
    assert.ok(result.actions.some((action) => action.path === skillMd && action.status === 'remove'));
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('.gitignore trailing tab is not treated as covering .workflow/', () => {
  const targetDir = makeTempDir();
  try {
    assert.equal(gitignoreHasWorkflowRule('.workflow/\t'), false);
    fs.writeFileSync(path.join(targetDir, '.gitignore'), '.workflow/\t\n', 'utf8');
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const gitignore = fs.readFileSync(path.join(targetDir, '.gitignore'), 'utf8');
    assert.match(gitignore, /^\.workflow\/\t$/m);
    assert.match(gitignore, /^\.workflow\/$/m);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('whitespace-only target and dangling-symlink ancestor are rejected', () => {
  assert.throws(() => syncWorkflowKit({ targetDir: '   ', platforms: ['claude-code'] }), /targetDir is required/);
  const cli = runSyncCli(['--target', '   ', '--dry-run']);
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /--target/);

  const parent = makeTempDir();
  try {
    const dangling = path.join(parent, 'dangling');
    fs.symlinkSync(path.join(parent, 'missing-dir'), dangling);
    const target = path.join(dangling, 'project');
    assert.throws(
      () => syncWorkflowKit({ targetDir: target, platforms: ['claude-code'], dryRun: true }),
      /not a usable directory|not a directory/,
    );
    assert.throws(
      () => syncWorkflowKit({ targetDir: target, platforms: ['claude-code'] }),
      /not a usable directory|not a directory/,
    );
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test('missing-manifest uninstall does not double-report file and parent dir removals', () => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    fs.rmSync(path.join(targetDir, '.claude/skills', MANIFEST_FILENAME));
    const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
    assertNoDoubleReportedRemovals(result.actions);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('--uninstall with case-variant manifest entries is clean', () => {
  const poisonings = [
    { skills: ['TDD'], files: ['TDD/SKILL.md'] },
    { skills: ['TDD'], files: ['tdd/SKILL.md'] },
    { skills: ['tdd'], files: ['TDD/SKILL.md'] },
  ];
  const caseInsensitiveDisk = isTmpdirCaseInsensitive();
  for (const poisoning of poisonings) {
    for (const renameOnDisk of caseInsensitiveDisk ? [false, true] : [false]) {
      const targetDir = makeTempDir();
      try {
        syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
        const bundle = path.join(targetDir, '.claude/skills');
        const tddDir = path.join(bundle, 'tdd');
        if (renameOnDisk) {
          fs.renameSync(path.join(tddDir, 'SKILL.md'), path.join(tddDir, 'skill.md'));
        }
        poisonManifest(path.join(bundle, MANIFEST_FILENAME), poisoning.skills, poisoning.files);
        const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'], uninstall: true });
        assertNoDoubleReportedRemovals(result.actions);
        assert.deepEqual(leftoverOwnershipWarnings(result), []);
        assert.throws(() => fs.lstatSync(tddDir), { code: 'ENOENT' });
        assert.throws(() => fs.lstatSync(path.join(bundle, 'TDD')), { code: 'ENOENT' });
      } finally {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
    }
  }
});

test('--prune does not emit duplicate removes for duplicate manifest entries', () => {
  const cases = [
    {
      skills: ['stale-kit-skill', 'stale-kit-skill'],
      files: ['stale-kit-skill/SKILL.md', 'stale-kit-skill/SKILL.md'],
    },
    {
      skills: ['stale-kit-skill', 'Stale-Kit-Skill'],
      files: ['stale-kit-skill/SKILL.md', 'Stale-Kit-Skill/SKILL.md'],
    },
  ];
  for (const poisoning of cases) {
    const targetDir = makeTempDir();
    try {
      syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
      const staleDir = path.join(targetDir, '.claude/skills/stale-kit-skill');
      fs.mkdirSync(staleDir, { recursive: true });
      fs.writeFileSync(path.join(staleDir, 'SKILL.md'), '# Stale\n', 'utf8');
      poisonManifest(path.join(targetDir, '.claude/skills', MANIFEST_FILENAME), poisoning.skills, poisoning.files);
      const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'], prune: true });
      assertNoDoubleReportedRemovals(result.actions);
      assert.throws(() => fs.lstatSync(staleDir), { code: 'ENOENT' });
    } finally {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  }
});

test('reserved filenames in manifest.skills are rejected', () => {
  const reserved = [
    'THIRD_PARTY_NOTICES.md',
    MANIFEST_FILENAME,
    'third_party_notices.md',
    '.DS-WORKFLOW-KIT-MANIFEST.json',
  ];
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const manifestPath = path.join(targetDir, '.claude/skills', MANIFEST_FILENAME);
    const originalManifest = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(originalManifest);
    const skillFile = path.join(targetDir, '.claude/skills/tdd/SKILL.md');
    const originalSkill = fs.readFileSync(skillFile, 'utf8');
    for (const name of reserved) {
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ ...parsed, skills: [...parsed.skills, name] }, null, 2),
        'utf8',
      );
      for (const extra of [{}, { prune: true }, { uninstall: true }]) {
        assert.throws(
          () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], ...extra }),
          /Corrupted kit manifest/,
        );
      }
      assert.equal(fs.readFileSync(skillFile, 'utf8'), originalSkill);
      fs.writeFileSync(manifestPath, originalManifest, 'utf8');
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('target under a regular file or ELOOP symlink throws a clean directory error', () => {
  const parent = makeTempDir();
  try {
    const file = path.join(parent, 'file.txt');
    fs.writeFileSync(file, 'not a directory\n', 'utf8');
    const underFile = path.join(file, 'sub');
    for (const dryRun of [true, false]) {
      assertCleanTargetError(
        () => syncWorkflowKit({ targetDir: underFile, platforms: ['claude-code'], dryRun }),
        /Target path is a file, not a directory/,
      );
    }

    const loop = path.join(parent, 'loop');
    fs.symlinkSync(loop, loop);
    const underLoop = path.join(loop, 'sub');
    for (const dryRun of [true, false]) {
      assertCleanTargetError(
        () => syncWorkflowKit({ targetDir: underLoop, platforms: ['claude-code'], dryRun }),
        /Target path is not a usable directory/,
      );
    }
  } finally {
    try {
      fs.unlinkSync(path.join(parent, 'loop'));
    } catch {
      // already gone
    }
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test('case-sensitive hard-link with flipped case is not unlinked during sync', (t) => {
  const targetDir = makeTempDir();
  try {
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    const skillFile = path.join(targetDir, '.claude/skills/tdd/SKILL.md');
    const flipped = path.join(targetDir, '.claude/skills/tdd/skill.md');
    try {
      fs.linkSync(skillFile, flipped);
    } catch {
      t.skip('filesystem does not support a flipped-case hard link');
      return;
    }
    const names = new Set(fs.readdirSync(path.dirname(skillFile)));
    if (!names.has('SKILL.md') || !names.has('skill.md')) {
      t.skip('requires a case-sensitive filesystem');
      return;
    }
    const ino = fs.lstatSync(flipped).ino;
    syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    assert.equal(fs.lstatSync(flipped).ino, ino);
    assert.equal(fs.existsSync(flipped), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('assertNoDoubleReportedRemovals rejects case-variant parent+child removals', () => {
  const actions = [
    { status: 'remove', path: path.join('/tmp', 'skills', 'tdd') },
    { status: 'remove', path: path.join('/tmp', 'skills', 'TDD', 'SKILL.md') },
  ];
  if (process.platform === 'darwin' || process.platform === 'win32') {
    assert.throws(
      () => assertNoDoubleReportedRemovals(actions),
      /double-reported removal/,
    );
  } else {
    assert.doesNotThrow(() => assertNoDoubleReportedRemovals(actions));
  }
});

test('sync succeeds for empty non-ASCII target under a traverse-only parent', (t) => {
  if (process.platform === 'win32' || process.getuid?.() === 0) {
    t.skip('requires non-root POSIX directory permissions');
    return;
  }
  const root = makeTempDir();
  const restricted = path.join(root, 'restricted');
  const targetDir = path.join(restricted, '作業1');
  fs.mkdirSync(targetDir, { recursive: true });
  try {
    fs.chmodSync(restricted, 0o111);
    assert.throws(() => fs.readdirSync(restricted), { code: 'EACCES' });
    assert.doesNotThrow(() => {
      syncWorkflowKit({ targetDir, platforms: ['claude-code'], dryRun: true });
    });
    const result = syncWorkflowKit({ targetDir, platforms: ['claude-code'] });
    assert.ok(result.skills.length > 0);
    assert.equal(result.warnings.some((warning) => /EACCES|EPERM/.test(warning)), false);
  } finally {
    try {
      fs.chmodSync(restricted, 0o755);
    } catch {
      // restore so recursive cleanup can proceed
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

