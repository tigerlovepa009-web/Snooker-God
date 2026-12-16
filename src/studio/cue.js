import * as THREE from 'https://esm.sh/three@0.170.0';

export const STUDIO_CUE_SPEC = Object.freeze({
  length: 8.15,
  tipRadius: 0.027,
  buttRadius: 0.088,
});

function createAshShaftTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const baseGrad = ctx.createLinearGradient(0, 0, 256, 0);
  baseGrad.addColorStop(0, '#d8bd8d');
  baseGrad.addColorStop(0.5, '#ebd5ac');
  baseGrad.addColorStop(1, '#cfa974');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical ash grain lines + chevron growth rings
  ctx.strokeStyle = 'rgba(130, 88, 44, 0.14)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * 256;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 6, 170, x - 6, 340, x, 512);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(116, 74, 34, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 40; y < 512; y += 92) {
    ctx.beginPath();
    ctx.moveTo(40, y + 36);
    ctx.lineTo(128, y);
    ctx.lineTo(216, y + 36);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createButtSpliceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich ebony base
  const ebonyGrad = ctx.createLinearGradient(0, 0, 256, 0);
  ebonyGrad.addColorStop(0, '#1e0d0a');
  ebonyGrad.addColorStop(0.5, '#331610');
  ebonyGrad.addColorStop(1, '#190a08');
  ctx.fillStyle = ebonyGrad;
  ctx.fillRect(0, 0, 256, 512);

  // Four-point hand-spliced mahogany + gold veneers
  const spliceOffsets = [0, 64, 128, 192];
  for (const x0 of spliceOffsets) {
    const cx = x0 + 32;
    ctx.fillStyle = '#7e2a12';
    ctx.beginPath();
    ctx.moveTo(cx, 56);
    ctx.lineTo(x0 + 58, 492);
    ctx.lineTo(x0 + 6, 492);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#d4a84f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, 62);
    ctx.lineTo(x0 + 56, 490);
    ctx.moveTo(cx, 62);
    ctx.lineTo(x0 + 8, 490);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Builds a composite snooker cue stick aligned along +Z (z=0 tip to z=8.15 butt).
 * Tip radius: 0.027, Butt radius: 0.088, Total length: 8.15.
 */
export function createStudioCue() {
  const cueGroup = new THREE.Group();
  cueGroup.name = 'StudioCueStick';

  const ashTexture = createAshShaftTexture();
  const buttTexture = createButtSpliceTexture();

  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x266c5d,
    roughness: 0.86,
    metalness: 0.02,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9b057,
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.65,
    clearcoat: 0.25,
  });

  const ashMat = new THREE.MeshStandardMaterial({
    map: ashTexture,
    roughness: 0.4,
    metalness: 0.02,
  });

  const buttMat = new THREE.MeshPhysicalMaterial({
    map: buttTexture,
    roughness: 0.26,
    metalness: 0.04,
    clearcoat: 0.6,
    clearcoatRoughness: 0.16,
  });

  const bumperMat = new THREE.MeshStandardMaterial({
    color: 0x161210,
    roughness: 0.9,
    metalness: 0.04,
  });

  const geometries = [];
  const materials = [tipMat, brassMat, ashMat, buttMat, bumperMat];
  const textures = [ashTexture, buttTexture];

  const addSegment = (rFront, rBack, length, zFront, material) => {
    const geo = new THREE.CylinderGeometry(rFront, rBack, length, 24);
    // Cylinder +Y -> -Z (front/tip), -Y -> +Z (back/butt)
    geo.rotateX(-Math.PI / 2);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.z = zFront + length * 0.5;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cueGroup.add(mesh);
    return mesh;
  };

  // Exact total length = 0.022 + 0.053 + 4.650 + 0.060 + 3.270 + 0.045 + 0.050 = 8.150
  addSegment(0.027, 0.027, 0.022, 0.0, tipMat);
  addSegment(0.0275, 0.0285, 0.053, 0.022, brassMat);
  addSegment(0.0285, 0.0615, 4.65, 0.075, ashMat);
  addSegment(0.062, 0.063, 0.06, 4.725, brassMat);
  addSegment(0.063, 0.088, 3.27, 4.785, buttMat);
  addSegment(0.088, 0.088, 0.045, 8.055, brassMat);
  addSegment(0.085, 0.077, 0.05, 8.1, bumperMat);

  cueGroup.userData.spec = STUDIO_CUE_SPEC;
  cueGroup.userData.dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return cueGroup;
}
