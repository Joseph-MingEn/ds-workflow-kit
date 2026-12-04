import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_PLATFORMS,
  CURATED_UPSTREAM_SKILLS,
  MANIFEST_FILENAME,
  applySkillOverlay,
  gitignoreHasWorkflowRule,
  normalizePlatforms,
  syncWorkflowKit,
  upsertMarkedSection,
} from '../scripts/sync.mjs';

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

test('normalizePlatforms supports aliases and rejects invalid values', () => {
  assert.deepEqual(normalizePlatforms('claude,agy,codex,cursor'), [
    'claude-code',
    'antigravity',
    'codex',
    'cursor',
  ]);
  assert.deepEqual(normalizePlatforms([]), ALL_PLATFORMS);
  assert.throws(() => normalizePlatforms('unknown-tool'), /Unknown platform/);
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
