import * as THREE from 'https://esm.sh/three@0.170.0';
import { OrbitControls } from 'https://esm.sh/three@0.170.0/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'https://esm.sh/three@0.170.0/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'https://esm.sh/three@0.170.0/examples/jsm/loaders/DRACOLoader.js';
import { SNOOKER_TABLE_SPEC, BALL_RADIUS } from '../snookerMath.ts';
import { createStudioCue } from './cue.js';
import { createStudioMannequin } from './character.js';
import { analyzeSceneMetrics } from './glbInspector.js';

export const STUDIO_SCALE = Object.freeze({
  unitsPerMetre: 5.6,
  floorY: -4.85,
  heightMarkerUnits: 9.8, // 175 cm person
  heightMarkerCm: 175,
});

const CAMERA_PRESETS = Object.freeze({
  reset: {
    position: [7.8, 1.4, 16.2],
    target: [0.0, 0.0, 0.0],
  },
  front: {
    position: [0.0, 0.2, 18.2],
    target: [0.0, 0.0, 0.0],
  },
  back: {
    position: [0.0, 0.2, -18.2],
    target: [0.0, 0.0, 0.0],
  },
  left: {
    position: [-18.2, 0.2, 0.0],
    target: [0.0, 0.0, 0.0],
  },
  right: {
    position: [18.2, 0.2, 0.0],
    target: [0.0, 0.0, 0.0],
  },
  top: {
    position: [0.0, 16.6, 0.05],
    target: [0.0, 0.0, 0.0],
  },
});

const PRESET_STORAGE_KEY = 'studio_camera_preset';

function detectSoftwareGl() {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createFeltTexture(maxAnisotropy) {
  const width = 1024;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Rich championship emerald cloth gradient
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.1,
    width * 0.5,
    height * 0.5,
    height * 0.65,
  );
  grad.addColorStop(0, '#16874a');
  grad.addColorStop(0.6, '#116d3b');
  grad.addColorStop(1, '#0b512b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle directional nap striations
  ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
  for (let y = 0; y < height; y += 3) {
    ctx.fillRect(0, y, width, 1);
  }

  // Baulk line and D-zone matching SNOOKER_TABLE_SPEC (bed 10 x 20)
  const pxPerUnitX = width / SNOOKER_TABLE_SPEC.bedWidth;
  const pxPerUnitZ = height / SNOOKER_TABLE_SPEC.bedLength;
  const baulkY = (SNOOKER_TABLE_SPEC.baulkZ + SNOOKER_TABLE_SPEC.bedLength * 0.5) * pxPerUnitZ;
  const centerX = width * 0.5;
  const dRadiusPx = SNOOKER_TABLE_SPEC.dRadius * pxPerUnitX;

  ctx.strokeStyle = 'rgba(244, 240, 224, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, baulkY);
  ctx.lineTo(width, baulkY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerX, baulkY, dRadiusPx, 0, Math.PI, false);
  ctx.stroke();

  // Subtle spot crosshairs
  const spots = Object.values(SNOOKER_TABLE_SPEC.spots);
  ctx.fillStyle = 'rgba(244, 240, 224, 0.62)';
  for (const s of spots) {
    const sx = (s.x + SNOOKER_TABLE_SPEC.bedWidth * 0.5) * pxPerUnitX;
    const sy = (s.z + SNOOKER_TABLE_SPEC.bedLength * 0.5) * pxPerUnitZ;
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMahoganyTexture(maxAnisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, 512, 0);
  base.addColorStop(0, '#44160e');
  base.addColorStop(0.5, '#5b1f14');
  base.addColorStop(1, '#3b120b');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(22, 6, 4, 0.13)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 84; i++) {
    const x = (i / 84) * 512;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 2.5, 170, x - 2.5, 340, x + 1, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(6, 7, 10, 0.78)');
  grad.addColorStop(0.45, 'rgba(6, 7, 10, 0.42)');
  grad.addColorStop(1.0, 'rgba(6, 7, 10, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeightScaleTexture(maxAnisotropy) {
  const width = 320;
  const height = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Anodized dark slate scale panel
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, width, height);

  // Subtle brushed border lines
  ctx.strokeStyle = '#d4a84f';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  // Metric ticks from 0 cm (bottom y=height) to 175 cm (top y=0)
  const totalCm = STUDIO_SCALE.heightMarkerCm;
  for (let cm = 0; cm <= totalCm; cm += 5) {
    const y = height - (cm / totalCm) * height;
    const isMajor = cm % 25 === 0;
    const isMid = cm % 10 === 0;

    ctx.strokeStyle = isMajor ? '#f3cf7a' : isMid ? 'rgba(232, 224, 208, 0.65)' : 'rgba(232, 224, 208, 0.28)';
    ctx.lineWidth = isMajor ? 4 : isMid ? 2.5 : 1.5;

    const tickLen = isMajor ? 58 : isMid ? 34 : 18;
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(14 + tickLen, y);
    ctx.stroke();

    if (isMajor && cm > 0 && cm < totalCm) {
      ctx.fillStyle = '#f5eedc';
      ctx.font = '700 28px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${cm} ซม.`, 84, y);
    }
  }

  // Table cloth height callout (~86.6 cm = 4.85u above floor y=-4.85)
  const tableHeightCm = ((0 - STUDIO_SCALE.floorY) / STUDIO_SCALE.unitsPerMetre) * 100;
  const tableY = height - (tableHeightCm / totalCm) * height;
  ctx.strokeStyle = '#38d38a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(14, tableY);
  ctx.lineTo(width - 14, tableY);
  ctx.stroke();

  ctx.fillStyle = '#5ee8a7';
  ctx.font = '700 22px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`ระดับผ้าสักหลาด (${Math.round(tableHeightCm)} ซม.)`, 26, tableY - 8);

  // Header badge at top
  ctx.fillStyle = '#d4a84f';
  ctx.fillRect(14, 14, width - 28, 76);
  ctx.fillStyle = '#171108';
  ctx.font = '800 30px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('175 ซม. (9.8 หน่วย)', 28, 52);

  // Base label placed cleanly above the steel collar
  ctx.fillStyle = '#d8dee9';
  ctx.font = '700 22px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText('0 ซม. (พื้น -4.85)', 24, height - 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildSnookerTable({ maxAnisotropy, contactShadowTex, disposables }) {
  const group = new THREE.Group();
  group.name = 'StudioSnookerTable';

  const spec = SNOOKER_TABLE_SPEC;
  const halfW = spec.bedWidth * 0.5; // 5
  const halfL = spec.bedLength * 0.5; // 10
  const cushionD = spec.cushionDepth; // 0.44
  const cushionH = spec.cushionHeight; // 0.218
  const railW = spec.railWidth; // 0.5
  const railTopY = spec.railTopY; // 0.235

  const feltTex = createFeltTexture(maxAnisotropy);
  const woodTex = createMahoganyTexture(maxAnisotropy);
  disposables.textures.push(feltTex, woodTex);

  const clothMat = new THREE.MeshStandardMaterial({
    map: feltTex,
    roughness: 0.9,
    metalness: 0.0,
  });

  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0x10713c,
    roughness: 0.86,
    metalness: 0.0,
  });

  const mahoganyMat = new THREE.MeshPhysicalMaterial({
    map: woodTex,
    roughness: 0.32,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });

  const pocketLinerMat = new THREE.MeshStandardMaterial({
    color: 0x100c0b,
    roughness: 0.92,
    metalness: 0.05,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a84f,
    roughness: 0.24,
    metalness: 0.9,
    anisotropy: 0.7,
  });

  const contactMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });

  disposables.materials.push(clothMat, cushionMat, mahoganyMat, pocketLinerMat, brassMat, contactMat);

  const trackGeo = (geo) => {
    disposables.geometries.push(geo);
    return geo;
  };

  // 1. Playing surface (10 x 20, cloth top at y = 0)
  const bedGeo = trackGeo(new THREE.BoxGeometry(spec.bedWidth + cushionD * 2, 0.18, spec.bedLength + cushionD * 2));
  const bedMesh = new THREE.Mesh(bedGeo, clothMat);
  bedMesh.position.y = -0.09; // Top face sits flush at y = 0
  bedMesh.receiveShadow = true;
  bedMesh.castShadow = true;
  group.add(bedMesh);

  // Under-bed cabinet apron
  const apronW = spec.bedWidth + (cushionD + railW) * 2 - 0.16;
  const apronL = spec.bedLength + (cushionD + railW) * 2 - 0.16;
  const apronGeo = trackGeo(new THREE.BoxGeometry(apronW, 0.64, apronL));
  const apronMesh = new THREE.Mesh(apronGeo, mahoganyMat);
  apronMesh.position.y = -0.44; // -0.12 to -0.76
  apronMesh.castShadow = true;
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // 2. Cushions (0.44 deep, 0.218 high above cloth y = 0)
  const endCushionSpanX = spec.bedWidth - 0.84; // leaves 0.42 corner pocket mouths
  const endCushionGeo = trackGeo(new THREE.BoxGeometry(endCushionSpanX, cushionH, cushionD));
  for (const zSign of [-1, 1]) {
    const cMesh = new THREE.Mesh(endCushionGeo, cushionMat);
    cMesh.position.set(0, cushionH * 0.5, zSign * (halfL + cushionD * 0.5));
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    group.add(cMesh);
  }

  const sideCushionSegLen = (spec.bedLength - 0.84 - 0.52) * 0.5; // corner + middle cutouts
  const sideCushionGeo = trackGeo(new THREE.BoxGeometry(cushionD, cushionH, sideCushionSegLen));
  const sideCenterZ = 0.26 + sideCushionSegLen * 0.5;
  for (const xSign of [-1, 1]) {
    for (const zSign of [-1, 1]) {
      const sMesh = new THREE.Mesh(sideCushionGeo, cushionMat);
      sMesh.position.set(xSign * (halfW + cushionD * 0.5), cushionH * 0.5, zSign * sideCenterZ);
      sMesh.castShadow = true;
      sMesh.receiveShadow = true;
      group.add(sMesh);
    }
  }

  // 3. Outer wooden rail (0.5 wide, top at y = 0.235)
  const railHeight = 0.36;
  const railCenterY = railTopY - railHeight * 0.5;
  const outerHalfW = halfW + cushionD + railW;
  const outerHalfL = halfL + cushionD + railW;

  const topBottomRailGeo = trackGeo(new THREE.BoxGeometry(outerHalfW * 2, railHeight, railW));
  for (const zSign of [-1, 1]) {
    const rMesh = new THREE.Mesh(topBottomRailGeo, mahoganyMat);
    rMesh.position.set(0, railCenterY, zSign * (halfL + cushionD + railW * 0.5));
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    group.add(rMesh);
  }

  const sideRailLen = (halfL + cushionD) * 2;
  const sideRailGeo = trackGeo(new THREE.BoxGeometry(railW, railHeight, sideRailLen));
  for (const xSign of [-1, 1]) {
    const rMesh = new THREE.Mesh(sideRailGeo, mahoganyMat);
    rMesh.position.set(xSign * (halfW + cushionD + railW * 0.5), railCenterY, 0);
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    group.add(rMesh);
  }

  // 4. Pocket wells + brushed brass rim bezels
  const pocketRingGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.26, 0.22, 24));
  const brassRimGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.036, 12, 24));
  brassRimGeo.rotateX(Math.PI / 2);
  for (const p of spec.pockets) {
    const liner = new THREE.Mesh(pocketRingGeo, pocketLinerMat);
    liner.position.set(p.x, 0.01, p.z);
    group.add(liner);

    const brassRim = new THREE.Mesh(brassRimGeo, brassMat);
    brassRim.position.set(p.x, railTopY + 0.005, p.z);
    group.add(brassRim);
  }

  // 5. Six turned legs anchored flush to floor y = -4.85
  const legPositions = [
    [-4.42, -8.92],
    [4.42, -8.92],
    [-4.22, 0.0],
    [4.22, 0.0],
    [-4.42, 8.92],
    [4.42, 8.92],
  ];

  const plinthGeo = trackGeo(new THREE.BoxGeometry(0.94, 0.28, 0.94));
  const legPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.39, 0.0),
    new THREE.Vector2(0.39, -0.16),
    new THREE.Vector2(0.45, -0.26),
    new THREE.Vector2(0.34, -0.42),
    new THREE.Vector2(0.48, -1.04),
    new THREE.Vector2(0.45, -1.56),
    new THREE.Vector2(0.31, -2.38),
    new THREE.Vector2(0.35, -2.62),
    new THREE.Vector2(0.24, -3.56),
    new THREE.Vector2(0.31, -3.82),
    new THREE.Vector2(0.31, -3.95),
    new THREE.Vector2(0.28, -3.99),
    new THREE.Vector2(0.0, -3.99),
  ];
  const legGeo = trackGeo(new THREE.LatheGeometry(legPts, 24));
  const footShadowGeo = trackGeo(new THREE.PlaneGeometry(1.75, 1.75));
  footShadowGeo.rotateX(-Math.PI / 2);

  for (const [lx, lz] of legPositions) {
    const plinth = new THREE.Mesh(plinthGeo, mahoganyMat);
    plinth.position.set(lx, -0.76, lz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const leg = new THREE.Mesh(legGeo, mahoganyMat);
    leg.position.set(lx, -0.86, lz); // -0.86 + (-3.99) = -4.85 floor contact
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);

    const footShadow = new THREE.Mesh(footShadowGeo, contactMat);
    footShadow.position.set(lx, STUDIO_SCALE.floorY + 0.01, lz);
    group.add(footShadow);
  }

  return group;
}

function buildHeightMarker({ maxAnisotropy, contactShadowTex, disposables }) {
  const group = new THREE.Group();
  group.name = 'StudioHeightMarker175cm';

  const trackGeo = (geo) => {
    disposables.geometries.push(geo);
    return geo;
  };

  const scaleTex = createHeightScaleTexture(maxAnisotropy);
  disposables.textures.push(scaleTex);

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4454,
    roughness: 0.35,
    metalness: 0.85,
  });

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcb45c,
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.75,
  });

  const rulerFaceMat = new THREE.MeshStandardMaterial({
    map: scaleTex,
    roughness: 0.5,
    metalness: 0.12,
  });

  const contactMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
  });

  disposables.materials.push(steelMat, goldMat, rulerFaceMat, contactMat);

  const totalH = STUDIO_SCALE.heightMarkerUnits; // 9.8 units = 175 cm

  // 1. Heavy weighted base seated at local y = 0 (placed at floorY = -4.85)
  const baseDiscGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.62, 0.12, 32));
  const baseDisc = new THREE.Mesh(baseDiscGeo, steelMat);
  baseDisc.position.y = 0.06;
  baseDisc.castShadow = true;
  baseDisc.receiveShadow = true;
  group.add(baseDisc);

  const baseCollarGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.16, 24));
  const baseCollar = new THREE.Mesh(baseCollarGeo, goldMat);
  baseCollar.position.y = 0.18;
  baseCollar.castShadow = true;
  group.add(baseCollar);

  // 2. Vertical structural spine (total height exact = 9.8 units)
  const spineGeo = trackGeo(new THREE.BoxGeometry(0.18, totalH, 0.14));
  const spine = new THREE.Mesh(spineGeo, steelMat);
  spine.position.y = totalH * 0.5;
  spine.castShadow = true;
  spine.receiveShadow = true;
  group.add(spine);

  // 3. High-contrast metric ruler panel mounted front & back of the spine
  const boardGeo = trackGeo(new THREE.BoxGeometry(1.18, totalH, 0.06));
  const board = new THREE.Mesh(boardGeo, [
    steelMat,
    steelMat,
    goldMat,
    steelMat,
    rulerFaceMat,
    rulerFaceMat,
  ]);
  board.position.set(0.68, totalH * 0.5, 0);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  // 4. Top 175 cm crown caliper arm exact at local y = 9.8
  const topArmGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.06, 0.22));
  const topArm = new THREE.Mesh(topArmGeo, goldMat);
  topArm.position.set(0.28, totalH - 0.03, 0);
  topArm.castShadow = true;
  group.add(topArm);

  // 5. Table height indicator bar at cloth y = 0 (local y = 4.85)
  const tableMarkGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.045, 0.16));
  const tableMark = new THREE.Mesh(tableMarkGeo, goldMat);
  tableMark.position.set(0.54, -STUDIO_SCALE.floorY, 0);
  group.add(tableMark);

  // 6. Floor contact shadow
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.9, 1.9));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(shadowGeo, contactMat);
  shadowMesh.position.y = 0.01;
  group.add(shadowMesh);

  // Place cleanly beside and slightly behind the mannequin on the floor y = -4.85 (hidden by default in Step 2)
  group.position.set(2.9, STUDIO_SCALE.floorY, -1.2);
  group.visible = false;
  return group;
}

export function createStudioScene({ container, onPresetChange }) {
  if (!container) {
    throw new Error('Missing studio viewport container');
  }

  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const initWidth = Math.max(container.clientWidth || window.innerWidth, 1);
  const initHeight = Math.max(container.clientHeight || window.innerHeight, 1);
  renderer.setSize(initWidth, initHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x161a21);
  scene.fog = new THREE.FogExp2(0x161a21, 0.011);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRenderTarget.texture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(42, initWidth / initHeight, 0.1, 180);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.6;
  controls.maxDistance = 46;
  controls.maxPolarAngle = Math.PI * 0.54;

  const disposables = {
    geometries: [],
    materials: [],
    textures: [envRenderTarget],
  };

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const contactShadowTex = createContactShadowTexture();
  disposables.textures.push(contactShadowTex);

  // Soft 3-point studio lighting + warm/cool contrast
  const hemiLight = new THREE.HemisphereLight(0xc2d8ff, 0x2c221b, 0.72);
  hemiLight.position.set(0, 22, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.75);
  keyLight.position.set(10, 15, 11);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 48;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 3;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.72);
  fillLight.position.set(-16, 10, -8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffead1, 0.78);
  rimLight.position.set(0, 14, -16);
  scene.add(rimLight);

  // Floor plane at y = -4.85 + non-fighting grid slightly above
  const floorGeo = new THREE.PlaneGeometry(88, 88);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f27,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.geometries.push(floorGeo);
  disposables.materials.push(floorMat);

  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = STUDIO_SCALE.floorY;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  const gridHelper = new THREE.GridHelper(56, 56, 0x6c7f99, 0x2c3442);
  gridHelper.position.y = STUDIO_SCALE.floorY + 0.012;
  const gridMaterials = Array.isArray(gridHelper.material)
    ? gridHelper.material
    : [gridHelper.material];
  for (const gm of gridMaterials) {
    gm.polygonOffset = true;
    gm.polygonOffsetFactor = -1;
    gm.polygonOffsetUnits = -1;
    gm.transparent = true;
    gm.opacity = 0.72;
  }
  scene.add(gridHelper);

  // Keep unused references intact for later steps (Step 2 shows only the mannequin)
  void buildSnookerTable;
  void createStudioCue;
  void BALL_RADIUS;

  // Articulated mannequin standing flush on floor y = -4.85
  const mannequin = createStudioMannequin();
  mannequin.group.position.set(0, STUDIO_SCALE.floorY, 0);
  scene.add(mannequin.group);
  scene.add(mannequin.skeletonHelper);

  const footShadowGeo = new THREE.PlaneGeometry(3.2, 2.6);
  footShadowGeo.rotateX(-Math.PI / 2);
  const footShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  disposables.geometries.push(footShadowGeo);
  disposables.materials.push(footShadowMat);
  const mannequinFloorShadow = new THREE.Mesh(footShadowGeo, footShadowMat);
  mannequinFloorShadow.position.set(0, STUDIO_SCALE.floorY + 0.008, 0.25);
  scene.add(mannequinFloorShadow);

  // 9.8-unit (175 cm) height marker hidden by default (toggleable from side panel)
  const heightMarker = buildHeightMarker({ maxAnisotropy, contactShadowTex, disposables });
  scene.add(heightMarker);

  // Custom uploaded GLB/GLTF preview container anchored at floor y = -4.85
  const customGlbAnchor = new THREE.Group();
  customGlbAnchor.name = 'StudioCustomGlbAnchor';
  customGlbAnchor.position.set(0, STUDIO_SCALE.floorY, 0);
  customGlbAnchor.visible = false;
  scene.add(customGlbAnchor);

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  let customGlbModel = null;
  let customGlbSkeletonHelper = null;
  let customGlbSkelMats = [];
  let customGlbMixer = null;
  let customGlbClips = [];
  let customGlbActiveAction = null;
  let customGlbActiveClipIndex = 0;
  let customGlbAnimPlaying = false;
  let customGlbAutoScale = true;
  let customGlbRawSize = new THREE.Vector3(0, 0, 0);
  let customGlbReport = null;
  let sharedSkeletonVisible = false;

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // On-demand render & camera preset transitions
  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let disposed = false;

  const targetCameraPos = new THREE.Vector3();
  const targetOrbitTarget = new THREE.Vector3();
  const transOffsetCur = new THREE.Vector3();
  const transOffsetGoal = new THREE.Vector3();
  const transQuat = new THREE.Quaternion();
  let isTransitioning = false;
  let lastFrameTime = performance.now();

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 4);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 16);
      }
    };
    frameId = window.setTimeout(poll, 4);
  }

  function requestRender() {
    if (disposed) return;
    if (renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = requestAnimationFrame(() => {
      if (disposed) return;
      renderDirty = false;

      const now = performance.now();
      const delta = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;

      let needsFollowUp = false;
      if (customGlbMixer && customGlbAnimPlaying && customGlbActiveAction) {
        customGlbMixer.update(delta);
        if (customGlbSkeletonHelper) {
          customGlbSkeletonHelper.updateMatrixWorld(true);
        }
        needsFollowUp = true;
      }

      if (isTransitioning) {
        if (isSoftwareGl) {
          camera.position.copy(targetCameraPos);
          controls.target.copy(targetOrbitTarget);
          controls.enableDamping = false;
          controls.update();
          isTransitioning = false;
        } else {
          const lambda = 12;
          const alpha = 1 - Math.exp(-lambda * delta);

          controls.target.lerp(targetOrbitTarget, alpha);
          transOffsetCur.copy(camera.position).sub(controls.target);
          transOffsetGoal.copy(targetCameraPos).sub(targetOrbitTarget);

          const lenCur = Math.max(transOffsetCur.length(), 0.001);
          const lenGoal = Math.max(transOffsetGoal.length(), 0.001);
          const nextLen = THREE.MathUtils.lerp(lenCur, lenGoal, alpha);

          transOffsetCur.normalize();
          transOffsetGoal.normalize();
          // Handle exact 180-degree orbit flips (e.g. front <-> back) smoothly around Y axis
          if (transOffsetCur.dot(transOffsetGoal) < -0.999) {
            transQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * alpha);
            transOffsetCur.applyQuaternion(transQuat);
          } else {
            transQuat.setFromUnitVectors(transOffsetCur, transOffsetGoal);
            transQuat.slerp(new THREE.Quaternion(), 1 - alpha);
            transOffsetCur.applyQuaternion(transQuat);
          }
          transOffsetCur.multiplyScalar(nextLen);
          camera.position.copy(controls.target).add(transOffsetCur);

          const distPos = camera.position.distanceTo(targetCameraPos);
          const distTarget = controls.target.distanceTo(targetOrbitTarget);
          if (distPos < 0.02 && distTarget < 0.015) {
            camera.position.copy(targetCameraPos);
            controls.target.copy(targetOrbitTarget);
            isTransitioning = false;
          } else {
            needsFollowUp = true;
          }
        }
      }

      // Suppress OrbitControls damping inertia while a preset transition is active
      const prevDamping = controls.enableDamping;
      if (isTransitioning) {
        controls.enableDamping = false;
      }
      const movedByDamping = controls.update();
      controls.enableDamping = prevDamping;

      if (camera.position.y < STUDIO_SCALE.floorY + 0.35) {
        camera.position.y = STUDIO_SCALE.floorY + 0.35;
      }

      renderer.render(scene, camera);

      const done = () => {
        renderBusy = false;
        if (disposed) return;
        if (renderDirty || needsFollowUp || (controls.enableDamping && movedByDamping)) {
          requestRender();
        }
      };

      if (isSoftwareGl) afterDraw(done);
      else done();
    });
  }

  function applyPreset(name, { immediate = false } = {}) {
    const presetKey = CAMERA_PRESETS[name] ? name : 'reset';
    const preset = CAMERA_PRESETS[presetKey];
    targetCameraPos.set(...preset.position);
    targetOrbitTarget.set(...preset.target);

    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, presetKey);
    } catch {
      // ignore storage errors
    }

    if (immediate || isSoftwareGl) {
      isTransitioning = false;
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      camera.position.copy(targetCameraPos);
      controls.target.copy(targetOrbitTarget);
      controls.update();
      controls.enableDamping = prevDamping;
    } else {
      isTransitioning = true;
      lastFrameTime = performance.now();
    }
    onPresetChange?.(presetKey);
    requestRender();
  }

  controls.addEventListener('start', () => {
    if (isTransitioning) {
      isTransitioning = false;
    }
  });
  controls.addEventListener('change', () => {
    requestRender();
  });

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    const width = Math.max(container.clientWidth || 1, 1);
    const height = Math.max(container.clientHeight || 1, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    requestRender();
  });
  resizeObserver.observe(container);

  // Restore saved camera preset (strictly prefixed with studio_) or default to reset
  let initialPreset = 'reset';
  try {
    const saved = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (saved && CAMERA_PRESETS[saved]) {
      initialPreset = saved;
    }
  } catch {
    // ignore storage errors
  }
  applyPreset(initialPreset, { immediate: true });

  function disposeCustomGlbResources() {
    customGlbAnimPlaying = false;
    customGlbActiveAction = null;
    if (customGlbMixer) {
      customGlbMixer.stopAllAction();
      customGlbMixer = null;
    }
    customGlbClips = [];
    customGlbActiveClipIndex = 0;

    if (customGlbSkeletonHelper) {
      scene.remove(customGlbSkeletonHelper);
      customGlbSkeletonHelper.geometry.dispose();
      customGlbSkelMats.forEach((m) => m.dispose());
      customGlbSkelMats = [];
      customGlbSkeletonHelper = null;
    }

    if (customGlbModel) {
      const disposedMaterials = new Set();
      const disposedTextures = new Set();
      customGlbModel.traverse((obj) => {
        if (obj.geometry) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          if (disposedMaterials.has(mat)) continue;
          disposedMaterials.add(mat);
          for (const val of Object.values(mat)) {
            if (val && val.isTexture && !disposedTextures.has(val)) {
              disposedTextures.add(val);
              val.dispose();
            }
          }
          mat.dispose();
        }
      });
      customGlbAnchor.remove(customGlbModel);
      customGlbModel = null;
    }

    customGlbAnchor.visible = false;
    customGlbReport = null;
  }

  function syncActiveActorVisibility() {
    const hasCustom = Boolean(customGlbModel);
    mannequin.group.visible = !hasCustom;
    customGlbAnchor.visible = hasCustom;
    mannequin.setSkeletonVisible(sharedSkeletonVisible && !hasCustom);
    if (customGlbSkeletonHelper) {
      customGlbSkeletonHelper.visible = sharedSkeletonVisible && hasCustom;
      if (customGlbSkeletonHelper.visible) {
        customGlbAnchor.updateMatrixWorld(true);
        customGlbSkeletonHelper.updateMatrixWorld(true);
      }
    }
  }

  function applyCustomGlbTransform() {
    if (!customGlbModel) return;
    customGlbModel.position.set(0, 0, 0);
    const scaleFactor =
      customGlbAutoScale && customGlbRawSize.y > 0.001
        ? STUDIO_SCALE.heightMarkerUnits / customGlbRawSize.y
        : 1;
    customGlbModel.scale.setScalar(scaleFactor);
    customGlbAnchor.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(customGlbModel);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      customGlbModel.position.set(
        customGlbAnchor.position.x - center.x,
        customGlbAnchor.position.y - box.min.y,
        customGlbAnchor.position.z - center.z,
      );
    }
    customGlbAnchor.updateMatrixWorld(true);
    if (customGlbSkeletonHelper) {
      customGlbSkeletonHelper.updateMatrixWorld(true);
    }
  }

  async function loadGlbFile(file) {
    if (!file) throw new Error('กรุณาเลือกไฟล์ .GLB หรือ .GLTF');
    const buffer = await file.arrayBuffer();
    const gltf = await new Promise((resolve, reject) => {
      gltfLoader.parse(buffer, '', resolve, reject);
    });

    disposeCustomGlbResources();

    const model = gltf.scene || gltf.scenes?.[0];
    if (!model) {
      throw new Error('ไม่พบฉากหรือโมเดล 3 มิติภายในไฟล์นี้');
    }

    let triangleCount = 0;
    let meshCount = 0;
    let skinnedMeshCount = 0;
    const matSet = new Set();
    const texSet = new Set();
    let maxTexturePx = 0;
    const boneNames = [];

    model.traverse((obj) => {
      if (obj.isBone) {
        boneNames.push(obj.name || 'Bone');
      }
      if (obj.isMesh) {
        meshCount += 1;
        if (obj.isSkinnedMesh) {
          skinnedMeshCount += 1;
          if (obj.skeleton?.bones) {
            for (const b of obj.skeleton.bones) {
              if (b?.name) boneNames.push(b.name);
            }
          }
        }
        obj.castShadow = !isSoftwareGl;
        obj.receiveShadow = true;

        const geo = obj.geometry;
        if (geo) {
          if (geo.index) {
            triangleCount += geo.index.count / 3;
          } else if (geo.attributes?.position) {
            triangleCount += geo.attributes.position.count / 3;
          }
        }

        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          matSet.add(mat);
          if ('envMapIntensity' in mat && typeof mat.envMapIntensity === 'number') {
            mat.envMapIntensity = Math.max(mat.envMapIntensity, 0.85);
          }
          for (const val of Object.values(mat)) {
            if (val && val.isTexture) {
              texSet.add(val);
              const w = Number(val.image?.width || 0);
              const h = Number(val.image?.height || 0);
              maxTexturePx = Math.max(maxTexturePx, w, h);
            }
          }
        }
      }
    });

    model.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(model);
    if (!rawBox.isEmpty()) {
      rawBox.getSize(customGlbRawSize);
    } else {
      customGlbRawSize.set(0, 0, 0);
    }

    customGlbModel = model;
    customGlbAnchor.add(customGlbModel);
    applyCustomGlbTransform();

    if (boneNames.length > 0) {
      customGlbSkeletonHelper = new THREE.SkeletonHelper(customGlbModel);
      customGlbSkeletonHelper.name = 'StudioCustomGlbSkeleton';
      customGlbSkeletonHelper.renderOrder = 25;
      customGlbSkelMats = Array.isArray(customGlbSkeletonHelper.material)
        ? customGlbSkeletonHelper.material
        : [customGlbSkeletonHelper.material];
      for (const m of customGlbSkelMats) {
        m.depthTest = false;
        m.transparent = true;
        m.opacity = 0.92;
      }
      scene.add(customGlbSkeletonHelper);
    }

    customGlbClips = Array.isArray(gltf.animations) ? gltf.animations : [];
    if (customGlbClips.length > 0) {
      customGlbMixer = new THREE.AnimationMixer(customGlbModel);
      customGlbActiveClipIndex = 0;
      customGlbActiveAction = customGlbMixer.clipAction(customGlbClips[0]);
      customGlbActiveAction.play();
      customGlbAnimPlaying = false;
      customGlbMixer.update(0);
    }

    customGlbReport = analyzeSceneMetrics({
      fileName: file.name,
      fileSizeBytes: file.size,
      triangleCount,
      meshCount,
      skinnedMeshCount,
      materialCount: matSet.size,
      textureCount: texSet.size,
      maxTexturePx,
      boneNames,
      animationNames: customGlbClips.map((c, idx) => c.name || `Animation ${idx + 1}`),
      rawSize: { x: customGlbRawSize.x, y: customGlbRawSize.y, z: customGlbRawSize.z },
      targetHeightUnits: STUDIO_SCALE.heightMarkerUnits,
    });

    syncActiveActorVisibility();
    requestRender();
    return customGlbReport;
  }

  return {
    setCameraPreset(name) {
      applyPreset(name, { immediate: false });
    },
    getAvailablePresets() {
      return Object.keys(CAMERA_PRESETS);
    },
    getCurrentPreset() {
      try {
        const saved = window.localStorage.getItem(PRESET_STORAGE_KEY);
        return saved && CAMERA_PRESETS[saved] ? saved : 'reset';
      } catch {
        return 'reset';
      }
    },
    setHeightMarkerVisible(visible) {
      heightMarker.visible = Boolean(visible);
      requestRender();
    },
    isHeightMarkerVisible() {
      return heightMarker.visible;
    },
    glb: {
      loadFile: loadGlbFile,
      clear() {
        disposeCustomGlbResources();
        syncActiveActorVisibility();
        requestRender();
      },
      hasCustomModel() {
        return Boolean(customGlbModel);
      },
      getReport() {
        return customGlbReport;
      },
      setAutoScale(enabled) {
        customGlbAutoScale = Boolean(enabled);
        applyCustomGlbTransform();
        requestRender();
      },
      isAutoScale() {
        return customGlbAutoScale;
      },
      setAnimationIndex(index) {
        if (!customGlbMixer || !customGlbClips.length) return;
        const safeIdx = THREE.MathUtils.clamp(Number(index) || 0, 0, customGlbClips.length - 1);
        customGlbActiveClipIndex = safeIdx;
        if (customGlbActiveAction) {
          customGlbActiveAction.stop();
        }
        customGlbActiveAction = customGlbMixer.clipAction(customGlbClips[safeIdx]);
        customGlbActiveAction.reset().play();
        customGlbMixer.update(0);
        requestRender();
      },
      getAnimationIndex() {
        return customGlbActiveClipIndex;
      },
      setAnimationPlaying(playing) {
        customGlbAnimPlaying = Boolean(playing) && Boolean(customGlbMixer && customGlbActiveAction);
        if (customGlbAnimPlaying) {
          lastFrameTime = performance.now();
          requestRender();
        }
      },
      isAnimationPlaying() {
        return customGlbAnimPlaying;
      },
    },
    mannequin: {
      setProportions(props) {
        const metrics = mannequin.setProportions(props);
        requestRender();
        return metrics;
      },
      getProportions() {
        return mannequin.getProportions();
      },
      setAppearance(appearance) {
        const next = mannequin.setAppearance(appearance);
        requestRender();
        return next;
      },
      getAppearance() {
        return mannequin.getAppearance();
      },
      resetAppearance() {
        const next = mannequin.resetAppearance();
        requestRender();
        return next;
      },
      setSkeletonVisible(visible) {
        sharedSkeletonVisible = Boolean(visible);
        syncActiveActorVisibility();
        requestRender();
      },
      isSkeletonVisible() {
        return sharedSkeletonVisible;
      },
      getJointRotation(jointName) {
        return mannequin.getJointRotation(jointName);
      },
      setJointRotation(jointName, rot) {
        mannequin.setJointRotation(jointName, rot);
        requestRender();
      },
      setPoseMap(poseMap) {
        mannequin.setPoseMap(poseMap);
        requestRender();
      },
      getPoseMap() {
        return mannequin.getPoseMap();
      },
      resetPose() {
        mannequin.resetPose();
        requestRender();
      },
      resetProportions() {
        const metrics = mannequin.resetProportions();
        requestRender();
        return metrics;
      },
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeCustomGlbResources();
      dracoLoader.dispose();
      mannequin.dispose();
      gridHelper.geometry.dispose();
      gridMaterials.forEach((m) => m.dispose());
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
