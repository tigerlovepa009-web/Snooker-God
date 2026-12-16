import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORE_MIXAMO_BONES,
  analyzeSceneMetrics,
  evaluateMobileBudget,
  formatFileSize,
  normalizeBoneNameForMixamoCheck,
} from './glbInspector.js';

test('normalizeBoneNameForMixamoCheck strips common prefixes', () => {
  assert.equal(normalizeBoneNameForMixamoCheck('mixamorig:LeftArm'), 'LeftArm');
  assert.equal(normalizeBoneNameForMixamoCheck('mixamorig_Hips'), 'Hips');
  assert.equal(normalizeBoneNameForMixamoCheck('Armature|Spine2'), 'Spine2');
  assert.equal(normalizeBoneNameForMixamoCheck('Head'), 'Head');
});

test('evaluateMobileBudget classifies polygon and texture tiers', () => {
  assert.equal(evaluateMobileBudget(14500, 1024).level, 'good');
  assert.equal(evaluateMobileBudget(42000, 1024).level, 'warn');
  assert.equal(evaluateMobileBudget(12000, 4096).level, 'heavy');
  assert.equal(evaluateMobileBudget(95000, 1024).level, 'heavy');
});

test('formatFileSize formats bytes cleanly', () => {
  assert.equal(formatFileSize(850), '850 B');
  assert.equal(formatFileSize(5120), '5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
});

test('analyzeSceneMetrics detects Mixamo compatibility and scale to 175cm', () => {
  const report = analyzeSceneMetrics({
    fileName: 'pro_player.glb',
    fileSizeBytes: 3_145_728,
    triangleCount: 18500,
    meshCount: 4,
    skinnedMeshCount: 4,
    materialCount: 3,
    textureCount: 2,
    maxTexturePx: 1024,
    boneNames: CORE_MIXAMO_BONES.map((name) => `mixamorig:${name}`),
    animationNames: ['Idle', 'AimStance'],
    rawSize: { x: 1.5, y: 1.8, z: 0.5 },
  });

  assert.equal(report.hasBones, true);
  assert.equal(report.hasMixamoRig, true);
  assert.equal(report.matchedMixamoBones.length, CORE_MIXAMO_BONES.length);
  assert.equal(report.missingMixamoBones.length, 0);
  assert.equal(report.budget.level, 'good');
  assert.ok(Math.abs(report.recommendedScaleTo175Cm - 9.8 / 1.8) < 1e-6);
});

test('analyzeSceneMetrics handles static non-rigged meshes cleanly', () => {
  const report = analyzeSceneMetrics({
    fileName: 'statue.glb',
    fileSizeBytes: 512_000,
    triangleCount: 72000,
    meshCount: 1,
    skinnedMeshCount: 0,
    materialCount: 1,
    textureCount: 1,
    maxTexturePx: 2048,
    boneNames: [],
    animationNames: [],
    rawSize: { x: 1, y: 2, z: 1 },
  });

  assert.equal(report.hasBones, false);
  assert.equal(report.hasMixamoRig, false);
  assert.equal(report.budget.level, 'heavy');
});
