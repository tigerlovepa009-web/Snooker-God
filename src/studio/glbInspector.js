export const CORE_MIXAMO_BONES = Object.freeze([
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
]);

export function normalizeBoneNameForMixamoCheck(rawName) {
  if (typeof rawName !== 'string') return '';
  let name = rawName.trim();
  const pipeIdx = name.lastIndexOf('|');
  if (pipeIdx !== -1) {
    name = name.slice(pipeIdx + 1);
  }
  const colonIdx = name.lastIndexOf(':');
  if (colonIdx !== -1) {
    name = name.slice(colonIdx + 1);
  }
  name = name.replace(/^mixamorig[_.]?/i, '');
  return name.trim();
}

export function formatFileSize(bytes) {
  const safeBytes = Math.max(0, Number(bytes) || 0);
  if (safeBytes >= 1024 * 1024) {
    return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (safeBytes >= 1024) {
    return `${Math.round(safeBytes / 1024)} KB`;
  }
  return `${safeBytes} B`;
}

export function evaluateMobileBudget(triangleCount, maxTexturePx = 0) {
  const tris = Math.max(0, Number(triangleCount) || 0);
  const tex = Math.max(0, Number(maxTexturePx) || 0);

  if (tris <= 25000 && tex <= 1024) {
    return {
      level: 'good',
      label: 'เหมาะกับมือถือ (เบา/ลื่น)',
    };
  }
  if (tris <= 60000 && tex <= 2048) {
    return {
      level: 'warn',
      label: 'ปานกลาง (ควรลดโพลีกอน/เท็กซ์เจอร์ก่อนลงมือถือ)',
    };
  }
  return {
    level: 'heavy',
    label: 'หนักสำหรับมือถือ (แนะนำลดโพลีกอน/ย่อเท็กซ์เจอร์)',
  };
}

export function analyzeSceneMetrics({
  fileName = 'model.glb',
  fileSizeBytes = 0,
  triangleCount = 0,
  meshCount = 0,
  skinnedMeshCount = 0,
  materialCount = 0,
  textureCount = 0,
  maxTexturePx = 0,
  boneNames = [],
  animationNames = [],
  rawSize = { x: 0, y: 0, z: 0 },
  targetHeightUnits = 9.8,
}) {
  const uniqueRawBones = Array.from(new Set(boneNames.filter((b) => typeof b === 'string' && b.trim().length > 0)));
  const normalizedSet = new Set(uniqueRawBones.map((n) => normalizeBoneNameForMixamoCheck(n).toLowerCase()));

  const matchedMixamoBones = [];
  const missingMixamoBones = [];
  for (const coreBone of CORE_MIXAMO_BONES) {
    if (normalizedSet.has(coreBone.toLowerCase())) {
      matchedMixamoBones.push(coreBone);
    } else {
      missingMixamoBones.push(coreBone);
    }
  }

  const rawHeight = Math.max(0, Number(rawSize?.y) || 0);
  const rawWidth = Math.max(0, Number(rawSize?.x) || 0);
  const rawDepth = Math.max(0, Number(rawSize?.z) || 0);
  const recommendedScaleTo175Cm = rawHeight > 0.0001 ? targetHeightUnits / rawHeight : 1;

  const hasBones = uniqueRawBones.length > 0;
  const hasMixamoRig = matchedMixamoBones.length >= 12;

  let rigStatusLabel = 'ไม่มีกระดูก (Static Mesh - ขยับท่าทางไม่ได้)';
  if (hasMixamoRig) {
    rigStatusLabel = `มีกระดูกเข้ากันได้กับ Mixamo (${matchedMixamoBones.length}/${CORE_MIXAMO_BONES.length} ข้อต่อหลัก)`;
  } else if (hasBones) {
    rigStatusLabel = `มีกระดูก ${uniqueRawBones.length} ชิ้น (ชื่อกระดูกไม่ใช่ Mixamo มาตรฐาน)`;
  }

  return {
    fileName,
    fileSizeBytes,
    fileSizeLabel: formatFileSize(fileSizeBytes),
    triangleCount: Math.round(triangleCount),
    meshCount,
    skinnedMeshCount,
    materialCount,
    textureCount,
    maxTexturePx,
    boneCount: uniqueRawBones.length,
    boneNames: uniqueRawBones,
    matchedMixamoBones,
    missingMixamoBones,
    hasBones,
    hasMixamoRig,
    rigStatusLabel,
    animationCount: animationNames.length,
    animationNames: [...animationNames],
    rawSize: { x: rawWidth, y: rawHeight, z: rawDepth },
    recommendedScaleTo175Cm,
    budget: evaluateMobileBudget(triangleCount, maxTexturePx),
  };
}
