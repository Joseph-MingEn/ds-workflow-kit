import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
  'ds-report',
  'ds-workflow',
  'grill-me',
  'grilling',
  'tdd',
];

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
      else out.push(nextRel);
    }
  }
  walk(dir, '');
  return out;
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

test('full 4-platform sync installs 8 skills, injects overlays/adapters, copies SOP, and updates entry files', () => {
  const targetDir = makeTempDir();
  try {
    const result = syncWorkflowKit({ targetDir });
    assert.deepEqual(result.skills, EXPECTED_SKILLS);
    assert.equal(result.skills.length, 8);
    assert.equal(CURATED_UPSTREAM_SKILLS.length, 5);
    assert.equal(result.warnings.length, 0);

    for (const bundleRel of ['.agents/skills', '.claude/skills', '.cursor/skills']) {
      const bundleDir = path.join(targetDir, bundleRel);
      assert.ok(fs.existsSync(path.join(bundleDir, 'THIRD_PARTY_NOTICES.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, MANIFEST_FILENAME)));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-workflow', 'references', 'sop.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-workflow', 'references', 'journal-template.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-design', 'references', 'design-template.md')));
      assert.ok(fs.existsSync(path.join(bundleDir, 'ds-report', 'references', 'report-template.md')));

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

    // Entry files & .gitignore
    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /<!-- ds-workflow-kit:start -->/);
    assert.match(agentsMd, /ds-workflow/);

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

test('escaping and dangling symlinks are refused on write and unlinked safely on remove', () => {
  const targetDir = makeTempDir();
  const outsideFile = path.join(makeTempDir('ds-escape-'), 'host.txt');
  try {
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

    const danglingTarget = makeTempDir();
    fs.writeFileSync(path.join(danglingTarget, 'CLAUDE.md'), 'keep\n', 'utf8');
    fs.symlinkSync(path.join(danglingTarget, 'missing.md'), path.join(danglingTarget, '.gitignore'));
    assert.throws(
      () => syncWorkflowKit({ targetDir: danglingTarget, platforms: ['claude-code'] }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(danglingTarget).sort(), ['.gitignore', 'CLAUDE.md']);
    assert.equal(fs.readFileSync(path.join(danglingTarget, 'CLAUDE.md'), 'utf8'), 'keep\n');
    fs.rmSync(danglingTarget, { recursive: true, force: true });
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(path.dirname(outsideFile), { recursive: true, force: true });
  }
});

test('--upstream refuses symlinked LICENSE, skill dir, and SKILL.md', () => {
  const targetDir = makeTempDir();
  try {
    const licenseUpstream = copyUpstreamFixture();
    fs.rmSync(path.join(licenseUpstream, 'LICENSE'));
    fs.symlinkSync('/etc/passwd', path.join(licenseUpstream, 'LICENSE'));
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: licenseUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);
    fs.rmSync(licenseUpstream, { recursive: true, force: true });

    const skillDirUpstream = copyUpstreamFixture();
    const tddDir = path.join(skillDirUpstream, 'skills', 'tdd');
    const tddBackup = `${tddDir}.bak`;
    fs.renameSync(tddDir, tddBackup);
    fs.symlinkSync(tddBackup, tddDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: skillDirUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);
    fs.rmSync(skillDirUpstream, { recursive: true, force: true });

    const skillMdUpstream = copyUpstreamFixture();
    const skillMd = path.join(skillMdUpstream, 'skills', 'tdd', 'SKILL.md');
    fs.rmSync(skillMd);
    fs.symlinkSync('/etc/passwd', skillMd);
    assert.throws(
      () => syncWorkflowKit({ targetDir, platforms: ['claude-code'], upstreamDir: skillMdUpstream }),
      /symlink/,
    );
    assert.deepEqual(fs.readdirSync(targetDir), []);
    fs.rmSync(skillMdUpstream, { recursive: true, force: true });
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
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
    syncWorkflowKit({ targetDir: uninstallDir, platforms: ['claude-code'] });
    fs.writeFileSync(path.join(uninstallDir, 'CLAUDE.md'), `${START_MARKER}\norphan start\n`, 'utf8');
    const beforeUninstall = snapshotTree(uninstallDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir: uninstallDir, platforms: ['claude-code'], uninstall: true }),
      /found only one/,
    );
    assert.deepEqual(snapshotTree(uninstallDir), beforeUninstall);
    fs.rmSync(uninstallDir, { recursive: true, force: true });

    const gitignoreDir = makeTempDir();
    fs.symlinkSync('/tmp/ds-workflow-kit-gitignore-outside', path.join(gitignoreDir, '.gitignore'));
    const beforeGitignore = snapshotTree(gitignoreDir);
    assert.throws(
      () => syncWorkflowKit({ targetDir: gitignoreDir, platforms: ['claude-code'] }),
      /symlink/,
    );
    assert.deepEqual(snapshotTree(gitignoreDir), beforeGitignore);
    fs.rmSync(gitignoreDir, { recursive: true, force: true });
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
    assert.ok(!result.actions.some((action) => action.status !== 'unchanged' && action.path.startsWith(agentsDir)));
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
    fs.writeFileSync(path.join(childNegationDir, '.gitignore'), '.workflow/\n!.workflow/*\n', 'utf8');
    const childResult = syncWorkflowKit({ targetDir: childNegationDir, platforms: ['claude-code'] });
    assert.equal(childResult.warnings.length, 0);
    assert.equal(fs.readFileSync(path.join(childNegationDir, '.gitignore'), 'utf8'), '.workflow/\n!.workflow/*\n');
    fs.rmSync(childNegationDir, { recursive: true, force: true });

    const laterIgnoreDir = makeTempDir();
    fs.writeFileSync(path.join(laterIgnoreDir, '.gitignore'), '!.workflow/\n.workflow/\n', 'utf8');
    const later = syncWorkflowKit({ targetDir: laterIgnoreDir, platforms: ['claude-code'] });
    assert.equal(later.warnings.length, 0);
    assert.equal(fs.readFileSync(path.join(laterIgnoreDir, '.gitignore'), 'utf8'), '!.workflow/\n.workflow/\n');
    fs.rmSync(laterIgnoreDir, { recursive: true, force: true });

    const crlfDir = makeTempDir();
    fs.writeFileSync(path.join(crlfDir, '.gitignore'), 'keep\r\n\r\n', 'utf8');
    syncWorkflowKit({ targetDir: crlfDir, platforms: ['claude-code'] });
    const crlf = fs.readFileSync(path.join(crlfDir, '.gitignore'), 'utf8');
    assert.match(crlf, /keep\r\n\r\n# Local workflow scratch files \(ds-workflow-kit\)\r\n\.workflow\/\r\n/);
    fs.rmSync(crlfDir, { recursive: true, force: true });

    const noIgnoreDir = makeTempDir();
    const noIgnore = syncWorkflowKit({ targetDir: noIgnoreDir, platforms: ['claude-code'], updateGitignore: false });
    assert.equal(fs.existsSync(path.join(noIgnoreDir, '.gitignore')), false);
    assert.ok(!noIgnore.actions.some((action) => action.path.endsWith('.gitignore')));
    fs.rmSync(noIgnoreDir, { recursive: true, force: true });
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
      assert.doesNotMatch(review, /(?<!#)### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);
      assert.match(review, /#### (?:Cursor|Codex|Claude Code|Antigravity) 派發方式/);

      for (const core of ['ds-workflow', 'ds-design', 'ds-report']) {
        const yaml = fs.readFileSync(path.join(bundleDir, core, 'agents', 'openai.yaml'), 'utf8');
        assert.match(yaml, /interface:/);
        assert.match(yaml, /display_name:/);
        assert.match(yaml, /short_description:/);
      }
    }
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

