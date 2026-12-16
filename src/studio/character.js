import * as THREE from 'https://esm.sh/three@0.170.0';

export const MANNEQUIN_DEFAULTS = Object.freeze({
  heightCm: 175,
  shoulderWidth: 1.0,
  bodyThickness: 1.0,
  armLength: 1.0,
  legLength: 1.0,
});

export const CHARACTER_APPEARANCE_DEFAULTS = Object.freeze({
  preset: 'charcoal-burgundy',
  hairStyle: 'parted',
  skinColor: '#dfb396',
  hairColor: '#231b16',
  shirtColor: '#f4f4f0',
  waistcoatColor: '#1d232b',
  bowTieColor: '#6d1822',
  trousersColor: '#171a20',
  shoesColor: '#161618',
});

export const OUTFIT_PRESETS = Object.freeze([
  {
    id: 'charcoal-burgundy',
    label: 'เทาเข้ม-ขาว-เบอร์กันดี',
    colors: {
      shirtColor: '#f4f4f0',
      waistcoatColor: '#1d232b',
      bowTieColor: '#6d1822',
      trousersColor: '#171a20',
      shoesColor: '#161618',
    },
  },
  {
    id: 'navy-cream-gold',
    label: 'กรมท่า-ครีม-ทอง',
    colors: {
      shirtColor: '#f5efe2',
      waistcoatColor: '#1a2742',
      bowTieColor: '#b88b32',
      trousersColor: '#141d30',
      shoesColor: '#1b1411',
    },
  },
  {
    id: 'emerald-white-black',
    label: 'เขียวเข้ม-ขาว-ดำ',
    colors: {
      shirtColor: '#f5f6f4',
      waistcoatColor: '#12422a',
      bowTieColor: '#1b1d22',
      trousersColor: '#141519',
      shoesColor: '#121214',
    },
  },
]);

export const HAIR_STYLES = Object.freeze([
  { id: 'parted', label: 'แสกข้างคลาสสิก' },
  { id: 'slick', label: 'หวีเสยเรียบ' },
  { id: 'crop', label: 'สั้นเรียบร้อย' },
]);

// Approximate reference sizes in units at default 175 cm (9.8 units)
const BASE_SPEC = Object.freeze({
  headHeight: 1.3,
  neckHeight: 0.4,
  spineHeight: 0.55,
  spine1Height: 0.76,
  spine2Height: 0.82,
  neckYOnSpine2: 0.77,
  shoulderYOnSpine2: 0.45,
  shoulderHalfWidth: 1.18, // total shoulder width ~ 2.36-2.40
  clavicleOffset: 0.24,
  upperArmLen: 1.75,
  forearmLen: 1.5,
  palmLen: 0.54,
  handTotalLen: 1.05,
  thighLen: 2.5,
  shinLen: 2.4,
  ankleHeight: 0.3, // hip height = 0.3 + 2.4 + 2.5 = 5.2
  footLen: 1.5,
  aPoseArmAngle: 0.94, // ~54 deg from vertical -> classic A-pose
  aPoseLegAngle: 0.045, // subtle natural stance width
});

const FINGER_SPECS = Object.freeze([
  {
    name: 'Thumb',
    z: 0.168,
    y: -0.2,
    x: -0.028,
    rotX: -0.48,
    rotZ: -0.2,
    lengths: [0.145, 0.12, 0.1],
    radius: 0.05,
  },
  {
    name: 'Index',
    z: 0.132,
    y: -0.52,
    x: 0,
    rotX: -0.028,
    rotZ: 0.012,
    lengths: [0.195, 0.15, 0.125],
    radius: 0.042,
  },
  {
    name: 'Middle',
    z: 0.044,
    y: -0.54,
    x: 0,
    rotX: -0.004,
    rotZ: 0.008,
    lengths: [0.21, 0.165, 0.135],
    radius: 0.044,
  },
  {
    name: 'Ring',
    z: -0.044,
    y: -0.52,
    x: 0,
    rotX: 0.018,
    rotZ: 0.012,
    lengths: [0.195, 0.15, 0.125],
    radius: 0.041,
  },
  {
    name: 'Pinky',
    z: -0.126,
    y: -0.495,
    x: 0,
    rotX: 0.044,
    rotZ: 0.02,
    lengths: [0.16, 0.125, 0.105],
    radius: 0.036,
  },
]);

export const MANNEQUIN_JOINTS = Object.freeze([
  { name: 'Hips', label: 'สะโพก (Hips)' },
  { name: 'Spine', label: 'เอว (Spine)' },
  { name: 'Spine1', label: 'กลางลำตัว (Spine1)' },
  { name: 'Spine2', label: 'หน้าอก (Spine2)' },
  { name: 'Neck', label: 'คอ (Neck)' },
  { name: 'Head', label: 'ศีรษะ (Head)' },
  { name: 'LeftShoulder', label: 'ไหปลาร้าซ้าย (LeftShoulder)' },
  { name: 'LeftArm', label: 'ต้นแขนซ้าย (LeftArm)' },
  { name: 'LeftForeArm', label: 'ศอกซ้าย (LeftForeArm)' },
  { name: 'LeftHand', label: 'ข้อมือซ้าย (LeftHand)' },
  { name: 'RightShoulder', label: 'ไหปลาร้าขวา (RightShoulder)' },
  { name: 'RightArm', label: 'ต้นแขนขวา (RightArm)' },
  { name: 'RightForeArm', label: 'ศอกขวา (RightForeArm)' },
  { name: 'RightHand', label: 'ข้อมือขวา (RightHand)' },
  { name: 'LeftUpLeg', label: 'ต้นขาซ้าย (LeftUpLeg)' },
  { name: 'LeftLeg', label: 'เข่าซ้าย (LeftLeg)' },
  { name: 'LeftFoot', label: 'ข้อเท้าซ้าย (LeftFoot)' },
  { name: 'RightUpLeg', label: 'ต้นขาขวา (RightUpLeg)' },
  { name: 'RightLeg', label: 'เข่าขวา (RightLeg)' },
  { name: 'RightFoot', label: 'ข้อเท้าขวา (RightFoot)' },
  { name: 'LeftHandThumb1', label: 'นิ้วโป้งซ้าย ข้อ 1 (LeftHandThumb1)' },
  { name: 'LeftHandThumb2', label: 'นิ้วโป้งซ้าย ข้อ 2 (LeftHandThumb2)' },
  { name: 'LeftHandIndex1', label: 'นิ้วชี้ซ้าย ข้อ 1 (LeftHandIndex1)' },
  { name: 'LeftHandIndex2', label: 'นิ้วชี้ซ้าย ข้อ 2 (LeftHandIndex2)' },
  { name: 'LeftHandMiddle1', label: 'นิ้วกลางซ้าย ข้อ 1 (LeftHandMiddle1)' },
  { name: 'LeftHandMiddle2', label: 'นิ้วกลางซ้าย ข้อ 2 (LeftHandMiddle2)' },
  { name: 'LeftHandRing1', label: 'นิ้วนางซ้าย ข้อ 1 (LeftHandRing1)' },
  { name: 'LeftHandPinky1', label: 'นิ้วก้อยซ้าย ข้อ 1 (LeftHandPinky1)' },
  { name: 'RightHandThumb1', label: 'นิ้วโป้งขวา ข้อ 1 (RightHandThumb1)' },
  { name: 'RightHandThumb2', label: 'นิ้วโป้งขวา ข้อ 2 (RightHandThumb2)' },
  { name: 'RightHandIndex1', label: 'นิ้วชี้ขวา ข้อ 1 (RightHandIndex1)' },
  { name: 'RightHandIndex2', label: 'นิ้วชี้ขวา ข้อ 2 (RightHandIndex2)' },
  { name: 'RightHandMiddle1', label: 'นิ้วกลางขวา ข้อ 1 (RightHandMiddle1)' },
  { name: 'RightHandMiddle2', label: 'นิ้วกลางขวา ข้อ 2 (RightHandMiddle2)' },
  { name: 'RightHandRing1', label: 'นิ้วนางขวา ข้อ 1 (RightHandRing1)' },
  { name: 'RightHandPinky1', label: 'นิ้วก้อยขวา ข้อ 1 (RightHandPinky1)' },
]);

function normalizeHex(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function createCapsuleLatheProfile(length, topR, midR, botR, capTopR, capBotR, direction = -1, radialSegs = 16) {
  const pts = [];
  const capSteps = 4;

  if (direction < 0) {
    for (let i = 0; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.sin(a) * topR, Math.cos(a) * capTopR));
    }
    pts.push(new THREE.Vector2(topR * 0.98, -length * 0.18));
    pts.push(new THREE.Vector2(midR, -length * 0.48));
    pts.push(new THREE.Vector2(botR * 1.03, -length * 0.82));
    for (let i = 0; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.cos(a) * botR, -length - Math.sin(a) * capBotR));
    }
    pts.reverse();
  } else {
    for (let i = 0; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.sin(a) * botR, -Math.cos(a) * capBotR));
    }
    pts.push(new THREE.Vector2(botR * 1.02, length * 0.22));
    pts.push(new THREE.Vector2(midR, length * 0.55));
    pts.push(new THREE.Vector2(topR * 0.98, length * 0.86));
    for (let i = 0; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.cos(a) * topR, length + Math.sin(a) * capTopR));
    }
  }

  return new THREE.LatheGeometry(pts, radialSegs);
}

function createHeadGeometry(height) {
  const pts = [
    new THREE.Vector2(0.0, -0.06),
    new THREE.Vector2(0.21, -0.04),
    new THREE.Vector2(0.31, 0.05),
    new THREE.Vector2(0.385, 0.19),
    new THREE.Vector2(0.435, 0.44),
    new THREE.Vector2(0.46, 0.72),
    new THREE.Vector2(0.44, 0.97),
    new THREE.Vector2(0.34, height * 0.9),
    new THREE.Vector2(0.18, height * 0.982),
    new THREE.Vector2(0.0, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.scale(1.03, 1.0, 1.06);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0 && y < height * 0.44) {
      const t = 1 - Math.abs(y - height * 0.16) / (height * 0.34);
      pos.setZ(i, z + Math.max(0, t) * 0.055);
    } else if (z < 0 && y > height * 0.42) {
      pos.setZ(i, z - 0.05);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createNoseGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.39, 0.4);
  shape.lineTo(0.505, 0.415);
  shape.quadraticCurveTo(0.56, 0.44, 0.535, 0.5);
  shape.quadraticCurveTo(0.48, 0.605, 0.445, 0.665);
  shape.lineTo(0.39, 0.645);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const centerX = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    geo.translate(-centerX, 0, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function createEarGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.045, 0.09);
  shape.quadraticCurveTo(0.06, 0.12, 0.082, 0.025);
  shape.quadraticCurveTo(0.078, -0.1, 0.012, -0.12);
  shape.quadraticCurveTo(-0.048, -0.105, -0.052, -0.01);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.016,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    geo.translate(-cx, 0, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function createMouthGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.088, 0.28, 0.435),
    new THREE.Vector3(-0.04, 0.275, 0.46),
    new THREE.Vector3(0.0, 0.278, 0.465),
    new THREE.Vector3(0.04, 0.275, 0.46),
    new THREE.Vector3(0.088, 0.28, 0.435),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, 0.018, 8, false);
  geo.scale(1.0, 0.92, 0.78);
  geo.computeVertexNormals();
  return geo;
}

function createEyebrowGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.068, -0.007, -0.016),
    new THREE.Vector3(-0.02, 0.013, 0.005),
    new THREE.Vector3(0.032, 0.011, 0.005),
    new THREE.Vector3(0.072, -0.004, -0.014),
  ]);
  const geo = new THREE.TubeGeometry(curve, 10, 0.016, 7, false);
  geo.scale(1.0, 0.72, 0.68);
  geo.computeVertexNormals();
  return geo;
}

// Head radius profile helper matching createHeadGeometry for snug hairline generation
function evalHeadRadiusAtY(y, height) {
  const knots = [
    [0.19, 0.385],
    [0.44, 0.435],
    [0.72, 0.46],
    [0.97, 0.44],
    [height * 0.9, 0.34],
    [height * 0.982, 0.18],
    [height, 0.0],
  ];
  if (y <= knots[0][0]) return knots[0][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [y0, r0] = knots[i];
    const [y1, r1] = knots[i + 1];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return 0;
}

function createSculptedHairGeometry(height, style = 'crop') {
  // Single watertight conformal scalp mesh per hairstyle — zero detached/floating blocks
  const radialSegs = 34;
  const ringSegs = 18;
  const positions = [];
  const indices = [];

  for (let r = 0; r <= ringSegs; r++) {
    const v = r / ringSegs; // 0 = bottom hairline rim, 1 = crown apex
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const sinT = Math.sin(theta); // X direction
      const cosT = Math.cos(theta); // Z direction (+1 = front forehead, -1 = back nape)

      let rimY;
      if (cosT >= 0.22) {
        const frontDip = style === 'parted' ? 0.05 : style === 'slick' ? 0.025 : 0.07;
        rimY = 0.885 - frontDip * Math.pow(cosT, 1.35);
      } else if (cosT >= -0.26) {
        const sideBlend = (cosT + 0.26) / 0.48;
        const templeDip = Math.exp(-Math.pow((cosT - 0.06) / 0.18, 2)) * 0.2;
        rimY = 0.56 + sideBlend * 0.325 - templeDip;
      } else {
        const backT = (-cosT - 0.26) / 0.74;
        rimY = 0.56 - backT * 0.18;
      }

      const topY = height + 0.045;
      let y = THREE.MathUtils.lerp(rimY, topY, Math.sin(v * Math.PI * 0.5));
      const headY = Math.min(y, height);
      const baseR = evalHeadRadiusAtY(headY, height);

      const rimFeather = Math.min(1, v * 3.8);
      let extraRadial = 0.042;
      let extraY = 0;

      const crownMask =
        Math.pow(Math.sin(Math.min(1, v * 1.12) * Math.PI), 0.85) *
        THREE.MathUtils.clamp((y - 0.82) / 0.3, 0, 1);

      if (style === 'parted') {
        const partGroove = Math.exp(-Math.pow((sinT + 0.36) / 0.16, 2)) * 0.026;
        const sweepSide = THREE.MathUtils.clamp((sinT + 0.28) * 0.8 + 0.36, 0, 1);
        const frontBias = THREE.MathUtils.clamp(0.45 + 0.55 * cosT, 0.18, 1);
        extraY += crownMask * (0.064 * sweepSide * frontBias - partGroove);
        extraRadial += crownMask * (0.036 * sweepSide - partGroove * 0.5);
      } else if (style === 'slick') {
        const centerBand = Math.exp(-Math.pow(sinT / 0.62, 2));
        const frontArch = THREE.MathUtils.clamp((cosT + 0.42) / 1.32, 0, 1);
        extraY += crownMask * centerBand * (0.052 + 0.058 * frontArch);
        extraRadial += crownMask * centerBand * (0.03 + 0.03 * frontArch);
      } else {
        extraY += crownMask * 0.018;
        extraRadial += crownMask * 0.014;
      }

      y += extraY * rimFeather;
      const rPad = extraRadial * (0.28 + 0.72 * rimFeather);
      const rx = (baseR + rPad) * 1.045;
      const rz = (baseR + rPad) * 1.075;

      const radialFactor = v === ringSegs ? 0 : 1;
      const px = sinT * rx * radialFactor;
      let pz = cosT * rz * radialFactor;
      if (cosT < 0 && headY > height * 0.42) {
        pz -= 0.052 * radialFactor * (-cosT);
      }
      positions.push(px, y, pz);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createWaistcoatUpperGeometry() {
  // Tailored upper waistcoat shell: edge columns follow the V-neckline directly for a razor-sharp lapel line
  const wrapSegs = 40;
  const totalCols = wrapSegs + 2; // +1 tucked inner-lapel border on each V-edge for crisp 3D thickness
  const heightSegs = 14;
  const length = 0.8;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs; // 0 = waist (-0.04) matching waistcoatMidGeo top, 1 = collar (+0.76)
    const y = THREE.MathUtils.lerp(-0.04, length - 0.04, t);

    let baseRx;
    let baseRz;
    if (t < 0.45) {
      const k = t / 0.45;
      baseRx = THREE.MathUtils.lerp(0.813, 0.9, k);
      baseRz = THREE.MathUtils.lerp(0.577, 0.615, k);
    } else {
      const k = (t - 0.45) / 0.55;
      baseRx = THREE.MathUtils.lerp(0.9, 0.52, Math.pow(k, 1.12));
      baseRz = THREE.MathUtils.lerp(0.615, 0.44, Math.pow(k, 1.12));
    }

    // Crisp V-opening widening steadily from top button up to shirt collar
    const vHalfWidth = 0.008 + Math.pow(t, 0.92) * 0.305;
    const edgeAngle = Math.asin(THREE.MathUtils.clamp(vHalfWidth / baseRx, 0.005, 0.78));
    const thetaStart = edgeAngle;
    const thetaEnd = Math.PI * 2 - edgeAngle;

    for (let col = 0; col <= totalCols; col++) {
      let uNorm;
      let isInnerLip = false;
      if (col === 0) {
        uNorm = 0;
        isInnerLip = true;
      } else if (col === totalCols) {
        uNorm = 1;
        isInnerLip = true;
      } else {
        uNorm = (col - 1) / wrapSegs;
      }

      const theta = THREE.MathUtils.lerp(thetaStart, thetaEnd, uNorm);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let px = sinT * baseRx;
      let pz = cosT * baseRz;

      if (isInnerLip) {
        // Fold lapel thickness cleanly inward inside shirtChestGeo
        px *= 0.92;
        pz -= 0.075;
      }

      positions.push(px, y, pz);
      uvs.push(uNorm, t);
    }
  }

  const stride = totalCols + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let col = 0; col < totalCols; col++) {
      const a = iy * stride + col;
      const b = a + 1;
      const c = (iy + 1) * stride + col;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCollarWingGeometry(sideSign) {
  const s = sideSign;
  const shape = new THREE.Shape();
  shape.moveTo(s * 0.025, 0.115);
  shape.lineTo(s * 0.255, 0.13);
  shape.lineTo(s * 0.34, -0.095);
  shape.lineTo(s * 0.145, -0.145);
  shape.lineTo(s * 0.025, -0.025);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 6,
  });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wrapZ = 0.405 - Math.pow(Math.abs(x) / 0.38, 1.45) * 0.23;
    const flareZ = y < 0 ? (-y) * 0.28 : 0;
    pos.setZ(i, z + wrapZ + flareZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBowTieGroup(material, geometries) {
  const group = new THREE.Group();
  const track = (g) => {
    geometries.push(g);
    return g;
  };

  for (const s of [-1, 1]) {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(s * 0.022, 0.028);
    wingShape.lineTo(s * 0.21, 0.084);
    wingShape.quadraticCurveTo(s * 0.232, 0.0, s * 0.21, -0.084);
    wingShape.lineTo(s * 0.022, -0.028);
    wingShape.closePath();

    const wingGeo = track(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.032,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.01,
        bevelSegments: 2,
        curveSegments: 6,
      }),
    );
    wingGeo.translate(0, 0, -0.016);
    const wingMesh = new THREE.Mesh(wingGeo, material);
    wingMesh.rotation.y = -s * 0.16;
    wingMesh.castShadow = true;
    group.add(wingMesh);
  }

  const knotGeo = track(new THREE.BoxGeometry(0.072, 0.068, 0.06));
  const knotMesh = new THREE.Mesh(knotGeo, material);
  knotMesh.castShadow = true;
  group.add(knotMesh);
  return group;
}

function createPalmGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.1, -0.02);
  shape.quadraticCurveTo(-0.135, -0.24, -0.122, -0.475);
  shape.quadraticCurveTo(-0.04, -0.515, 0.044, -0.518);
  shape.quadraticCurveTo(0.11, -0.51, 0.136, -0.488);
  shape.quadraticCurveTo(0.136, -0.32, 0.162, -0.195);
  shape.quadraticCurveTo(0.152, -0.09, 0.105, -0.02);
  shape.closePath();

  const depth = 0.068;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.044,
    bevelSize: 0.036,
    bevelSegments: 4,
    curveSegments: 12,
  });
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const centerX = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    geo.translate(-centerX, 0, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function createShoeUpperGeometry(ankleH, footLen) {
  // Tailored dress shoe upper seated neatly above a low welt sole
  const heelZ = -0.34;
  const toeZ = heelZ + footLen;
  const soleTopY = -ankleH + 0.055;
  const shape = new THREE.Shape();
  shape.moveTo(heelZ + 0.1, soleTopY);
  shape.lineTo(toeZ - 0.12, soleTopY);
  shape.quadraticCurveTo(toeZ + 0.03, soleTopY, toeZ - 0.02, soleTopY + 0.085);
  shape.quadraticCurveTo(toeZ - 0.15, soleTopY + 0.165, toeZ - 0.44, soleTopY + 0.21);
  shape.quadraticCurveTo(0.16, 0.04, 0.08, 0.075);
  shape.quadraticCurveTo(-0.15, 0.085, heelZ + 0.03, -0.035);
  shape.quadraticCurveTo(heelZ - 0.03, soleTopY + 0.08, heelZ + 0.1, soleTopY);

  const halfW = 0.155;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: halfW * 2,
    bevelEnabled: true,
    bevelThickness: 0.058,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(halfW, 0, 0);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const shiftY = soleTopY - geo.boundingBox.min.y;
    geo.translate(0, shiftY, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function createShoeSoleGeometry(ankleH, footLen) {
  const heelZ = -0.35;
  const toeZ = heelZ + footLen + 0.02;
  const shape = new THREE.Shape();
  shape.moveTo(heelZ + 0.05, -ankleH);
  shape.lineTo(heelZ + 0.42, -ankleH);
  shape.lineTo(heelZ + 0.44, -ankleH + 0.035);
  shape.lineTo(toeZ - 0.32, -ankleH + 0.035);
  shape.lineTo(toeZ - 0.1, -ankleH + 0.022);
  shape.lineTo(toeZ, -ankleH + 0.032);
  shape.lineTo(toeZ - 0.02, -ankleH + 0.072);
  shape.lineTo(heelZ + 0.05, -ankleH + 0.072);
  shape.closePath();

  const halfW = 0.175;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: halfW * 2,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(halfW, 0, 0);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const shiftY = -ankleH - geo.boundingBox.min.y;
    geo.translate(0, shiftY, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createStudioMannequin() {
  const root = new THREE.Group();
  root.name = 'StudioMannequinRoot';

  let currentAppearance = { ...CHARACTER_APPEARANCE_DEFAULTS };

  // Compact shared material palette (low draw overhead, phone-friendly)
  const materials = {
    skin: new THREE.MeshStandardMaterial({ color: currentAppearance.skinColor, roughness: 0.62, metalness: 0.02 }),
    hair: new THREE.MeshStandardMaterial({ color: currentAppearance.hairColor, roughness: 0.72, metalness: 0.04 }),
    shirt: new THREE.MeshStandardMaterial({ color: currentAppearance.shirtColor, roughness: 0.78, metalness: 0.02 }),
    waistcoat: new THREE.MeshStandardMaterial({
      color: currentAppearance.waistcoatColor,
      roughness: 0.68,
      metalness: 0.03,
    }),
    bowTie: new THREE.MeshStandardMaterial({
      color: currentAppearance.bowTieColor,
      roughness: 0.42,
      metalness: 0.08,
    }),
    trousers: new THREE.MeshStandardMaterial({
      color: currentAppearance.trousersColor,
      roughness: 0.76,
      metalness: 0.02,
    }),
    shoes: new THREE.MeshStandardMaterial({ color: currentAppearance.shoesColor, roughness: 0.24, metalness: 0.14 }),
    sole: new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.55, metalness: 0.05 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.34, metalness: 0.08 }),
    buckle: new THREE.MeshStandardMaterial({ color: 0xd4a84f, roughness: 0.24, metalness: 0.88 }),
    button: new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.32, metalness: 0.24 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.24, metalness: 0.0 }),
    iris: new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 0.22, metalness: 0.02 }),
    pupil: new THREE.MeshStandardMaterial({ color: 0x0f0f11, roughness: 0.18, metalness: 0.05 }),
    lip: new THREE.MeshStandardMaterial({ color: 0xb7786a, roughness: 0.56, metalness: 0.02 }),
  };

  const geometries = [];
  const trackGeo = (geo) => {
    geometries.push(geo);
    return geo;
  };

  const bones = {};
  const restEulers = {};
  const poseOffsets = {};
  const scalableParts = [];

  const registerBone = (name, parent, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    bone.rotation.set(rx, ry, rz);
    parent.add(bone);
    bones[name] = bone;
    restEulers[name] = new THREE.Euler(rx, ry, rz, 'XYZ');
    poseOffsets[name] = { xDeg: 0, yDeg: 0, zDeg: 0 };
    return bone;
  };

  const attachPart = (
    bone,
    geo,
    mat,
    { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, scaleMode = 'none' } = {},
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bone.add(mesh);
    scalableParts.push({ mesh, basePos: [x, y, z], baseScale: [sx, sy, sz], scaleMode });
    return mesh;
  };

  const attachObject = (bone, obj, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, scaleMode = 'none' } = {}) => {
    obj.position.set(x, y, z);
    obj.scale.set(sx, sy, sz);
    bone.add(obj);
    scalableParts.push({ mesh: obj, basePos: [x, y, z], baseScale: [sx, sy, sz], scaleMode });
    return obj;
  };

  // Core axial skeleton (5.20 + 0.55 + 0.76 + 0.82 + 0.77 + 0.40 + 1.30 = 9.80 exact)
  const hips = registerBone('Hips', root, 0, 5.2, 0);
  const spine = registerBone('Spine', hips, 0, BASE_SPEC.spineHeight, 0);
  const spine1 = registerBone('Spine1', spine, 0, BASE_SPEC.spine1Height, 0);
  const spine2 = registerBone('Spine2', spine1, 0, BASE_SPEC.spine2Height, 0);
  const neck = registerBone('Neck', spine2, 0, BASE_SPEC.neckYOnSpine2, 0);
  const head = registerBone('Head', neck, 0, BASE_SPEC.neckHeight, 0);

  // 1. Trousers pelvis + leather belt + brass buckle
  const pelvisGeo = trackGeo(createCapsuleLatheProfile(0.7, 0.61, 0.665, 0.615, 0.22, 0.34, 1, 20));
  attachPart(hips, pelvisGeo, materials.trousers, { y: -0.1, sx: 1.15, sy: 1.0, sz: 0.85, scaleMode: 'torso' });

  const beltBandGeo = trackGeo(createCapsuleLatheProfile(0.14, 0.625, 0.635, 0.625, 0.02, 0.02, 1, 22));
  attachPart(hips, beltBandGeo, materials.belt, { y: 0.44, sx: 1.15, sy: 1.0, sz: 0.85, scaleMode: 'torso' });

  const buckleGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.05));
  attachPart(hips, buckleGeo, materials.buckle, { y: 0.51, z: 0.535, scaleMode: 'torso' });

  // 2. Lower & Mid Waistcoat (covers Spine + Spine1 cleanly; 5 vertical buttons; zero skin underneath)
  const waistcoatLowerGeo = trackGeo(createCapsuleLatheProfile(0.84, 0.625, 0.61, 0.615, 0.22, 0.2, 1, 20));
  attachPart(spine, waistcoatLowerGeo, materials.waistcoat, {
    y: -0.04,
    sx: 1.13,
    sy: 1.0,
    sz: 0.83,
    scaleMode: 'torso',
  });

  const waistcoatMidGeo = trackGeo(createCapsuleLatheProfile(0.88, 0.695, 0.665, 0.625, 0.22, 0.22, 1, 20));
  attachPart(spine1, waistcoatMidGeo, materials.waistcoat, {
    y: -0.05,
    sx: 1.17,
    sy: 1.0,
    sz: 0.83,
    scaleMode: 'torso',
  });

  const buttonGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12));
  buttonGeo.rotateX(Math.PI / 2);
  for (const by of [0.16, 0.44]) {
    attachPart(spine, buttonGeo, materials.button, { y: by, z: 0.525, scaleMode: 'torso' });
  }
  for (const by of [0.02, 0.3, 0.58]) {
    attachPart(spine1, buttonGeo, materials.button, { y: by, z: 0.55, scaleMode: 'torso' });
  }

  // 3. Upper Chest: White dress shirt bib tucked inside seamless V-neck waistcoat shell + collar + bow tie
  const shirtChestGeo = trackGeo(createCapsuleLatheProfile(0.74, 0.48, 0.71, 0.62, 0.08, 0.16, 1, 22));
  attachPart(spine2, shirtChestGeo, materials.shirt, { y: -0.02, sx: 1.08, sy: 1.0, sz: 0.78, scaleMode: 'chest' });

  const waistcoatUpperGeo = trackGeo(createWaistcoatUpperGeometry());
  attachPart(spine2, waistcoatUpperGeo, materials.waistcoat, { y: 0, sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'chest' });

  // Shirt neckband & collar wings + Bow Tie positioned cleanly ahead of neck & shirt chest
  const neckBandGeo = trackGeo(createCapsuleLatheProfile(0.16, 0.34, 0.375, 0.415, 0.04, 0.04, 1, 18));
  attachPart(spine2, neckBandGeo, materials.shirt, {
    y: BASE_SPEC.neckYOnSpine2 - 0.07,
    sx: 1.0,
    sy: 1.0,
    sz: 1.06,
    scaleMode: 'neckCollar',
  });

  const collarWingLeftGeo = trackGeo(createCollarWingGeometry(1));
  const collarWingRightGeo = trackGeo(createCollarWingGeometry(-1));
  attachPart(spine2, collarWingLeftGeo, materials.shirt, {
    y: BASE_SPEC.neckYOnSpine2 - 0.01,
    sx: 1.0,
    sy: 1.0,
    sz: 1.0,
    scaleMode: 'neckCollar',
  });
  attachPart(spine2, collarWingRightGeo, materials.shirt, {
    y: BASE_SPEC.neckYOnSpine2 - 0.01,
    sx: 1.0,
    sy: 1.0,
    sz: 1.0,
    scaleMode: 'neckCollar',
  });

  const bowTieGroup = createBowTieGroup(materials.bowTie, geometries);
  attachObject(spine2, bowTieGroup, {
    y: BASE_SPEC.neckYOnSpine2 - 0.01,
    z: 0.445,
    scaleMode: 'neckCollar',
  });

  // 4. Neck, Head & Simple Semi-Realistic Face (Eyes, Eyebrows, Nose, Mouth, Ears)
  const neckGeo = trackGeo(createCapsuleLatheProfile(BASE_SPEC.neckHeight + 0.05, 0.275, 0.3, 0.355, 0.14, 0.18, 1, 18));
  attachPart(neck, neckGeo, materials.skin, { y: -0.05, sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'neck' });

  const headGeo = trackGeo(createHeadGeometry(BASE_SPEC.headHeight));
  attachPart(head, headGeo, materials.skin, { y: 0, sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'head' });

  const noseGeo = trackGeo(createNoseGeometry());
  attachPart(head, noseGeo, materials.skin, { y: 0, sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'head' });

  const mouthGeo = trackGeo(createMouthGeometry());
  attachPart(head, mouthGeo, materials.lip, { z: 0.008, sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'head' });

  const earGeo = trackGeo(createEarGeometry());
  const eyeSphereGeo = trackGeo(new THREE.SphereGeometry(1, 12, 10));
  const eyebrowGeo = trackGeo(createEyebrowGeometry());

  for (const sideSign of [1, -1]) {
    attachPart(head, earGeo, materials.skin, {
      x: sideSign * 0.44,
      y: 0.56,
      z: -0.02,
      ry: sideSign * 0.18,
      scaleMode: 'head',
    });

    attachPart(head, eyeSphereGeo, materials.eyeWhite, {
      x: sideSign * 0.16,
      y: 0.648,
      z: 0.43,
      sx: 0.062,
      sy: 0.031,
      sz: 0.024,
      ry: sideSign * 0.22,
      scaleMode: 'head',
    });
    attachPart(head, eyeSphereGeo, materials.iris, {
      x: sideSign * 0.16,
      y: 0.648,
      z: 0.449,
      sx: 0.029,
      sy: 0.027,
      sz: 0.013,
      ry: sideSign * 0.22,
      scaleMode: 'head',
    });
    attachPart(head, eyeSphereGeo, materials.pupil, {
      x: sideSign * 0.16,
      y: 0.648,
      z: 0.456,
      sx: 0.015,
      sy: 0.015,
      sz: 0.008,
      ry: sideSign * 0.22,
      scaleMode: 'head',
    });

    attachPart(head, eyeSphereGeo, materials.skin, {
      x: sideSign * 0.16,
      y: 0.671,
      z: 0.435,
      sx: 0.065,
      sy: 0.014,
      sz: 0.022,
      ry: sideSign * 0.22,
      scaleMode: 'head',
    });

    attachPart(head, eyebrowGeo, materials.hair, {
      x: sideSign * 0.162,
      y: 0.722,
      z: 0.448,
      sx: sideSign,
      ry: sideSign * 0.24,
      rz: -sideSign * 0.04,
      scaleMode: 'head',
    });
  }

  // 5. Three conformal short Hair Styles attached to Head
  const hairStyleGroups = {
    parted: new THREE.Group(),
    slick: new THREE.Group(),
    crop: new THREE.Group(),
  };

  for (const styleKey of ['parted', 'slick', 'crop']) {
    const hairGeo = trackGeo(createSculptedHairGeometry(BASE_SPEC.headHeight, styleKey));
    const hairMesh = new THREE.Mesh(hairGeo, materials.hair);
    hairMesh.castShadow = true;
    hairMesh.receiveShadow = true;
    hairStyleGroups[styleKey].add(hairMesh);
    attachObject(head, hairStyleGroups[styleKey], { scaleMode: 'head' });
  }

  // 6. Long-Sleeve Dress Shirt Arms + Shirt Cuffs + Bare Hands
  const shoulderCapGeo = trackGeo(new THREE.SphereGeometry(0.275, 16, 14));
  const clavicleShirtGeo = trackGeo(createCapsuleLatheProfile(0.95, 0.25, 0.285, 0.305, 0.19, 0.21, 1, 16));
  const sleeveUpperGeo = trackGeo(createCapsuleLatheProfile(BASE_SPEC.upperArmLen, 0.268, 0.236, 0.196, 0.235, 0.185, -1, 16));
  const sleeveForeGeo = trackGeo(createCapsuleLatheProfile(BASE_SPEC.forearmLen - 0.14, 0.196, 0.206, 0.158, 0.18, 0.14, -1, 16));
  const cuffGeo = trackGeo(createCapsuleLatheProfile(0.18, 0.162, 0.165, 0.16, 0.03, 0.03, -1, 16));
  const cuffButtonGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 10));
  cuffButtonGeo.rotateZ(Math.PI / 2);

  const wristCapGeo = trackGeo(new THREE.SphereGeometry(0.118, 12, 10));
  const palmGeo = trackGeo(createPalmGeometry());
  const unitSphereGeo = trackGeo(new THREE.SphereGeometry(1, 10, 8));

  // Trousers legs + Knee cap + Dress Shoes + Dark Sock Collar
  const trouserThighGeo = trackGeo(createCapsuleLatheProfile(BASE_SPEC.thighLen, 0.425, 0.37, 0.262, 0.36, 0.248, -1, 18));
  const trouserShinGeo = trackGeo(createCapsuleLatheProfile(BASE_SPEC.shinLen - 0.03, 0.258, 0.252, 0.205, 0.24, 0.04, -1, 18));
  const trouserKneeCapGeo = trackGeo(new THREE.SphereGeometry(0.252, 14, 12));
  const sockCollarGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.22, 14));
  const shoeUpperGeo = trackGeo(createShoeUpperGeometry(BASE_SPEC.ankleHeight, BASE_SPEC.footLen));
  const shoeSoleGeo = trackGeo(createShoeSoleGeometry(BASE_SPEC.ankleHeight, BASE_SPEC.footLen));

  const fingerPhalanxGeos = FINGER_SPECS.map((f) =>
    f.lengths.map((len, idx) => {
      const rTop = f.radius * (1 - idx * 0.11);
      const rBot = f.radius * (1 - (idx + 1) * 0.125);
      return trackGeo(
        createCapsuleLatheProfile(len, rTop, (rTop + rBot) * 0.54, rBot, rTop * 0.94, rBot * 0.94, -1, 12),
      );
    }),
  );

  // Arms + Dress Shirt Sleeves + Cuffs + Bare Hands
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    const shoulder = registerBone(
      `${side}Shoulder`,
      spine2,
      sign * BASE_SPEC.clavicleOffset,
      BASE_SPEC.shoulderYOnSpine2,
      0,
    );
    const armOffsetX = BASE_SPEC.shoulderHalfWidth - BASE_SPEC.clavicleOffset;
    const arm = registerBone(`${side}Arm`, shoulder, sign * armOffsetX, 0, 0, 0, 0, sign * BASE_SPEC.aPoseArmAngle);
    const forearm = registerBone(`${side}ForeArm`, arm, 0, -BASE_SPEC.upperArmLen, 0);
    const hand = registerBone(`${side}Hand`, forearm, 0, -BASE_SPEC.forearmLen, 0);

    const clavMesh = attachPart(shoulder, clavicleShirtGeo, materials.shirt, {
      x: 0,
      y: 0.11,
      z: 0,
      sx: 1.0,
      sy: 1.0,
      sz: 0.92,
      scaleMode: 'clavicle',
    });
    clavMesh.rotation.z = -sign * (Math.PI * 0.5 + 0.15);

    attachPart(arm, shoulderCapGeo, materials.shirt, {
      x: -sign * 0.04,
      y: -0.01,
      sx: 0.94,
      sy: 1.0,
      sz: 0.96,
      scaleMode: 'limbThickness',
    });
    attachPart(arm, sleeveUpperGeo, materials.shirt, { scaleMode: 'upperArm' });
    attachPart(forearm, sleeveForeGeo, materials.shirt, { scaleMode: 'forearm' });
    attachPart(forearm, cuffGeo, materials.shirt, {
      y: -(BASE_SPEC.forearmLen - 0.16),
      sx: 0.88,
      sy: 1.0,
      sz: 1.04,
      scaleMode: 'forearmCuff',
    });
    attachPart(forearm, cuffButtonGeo, materials.button, {
      x: sign * 0.148,
      y: -(BASE_SPEC.forearmLen - 0.08),
      z: -0.02,
      scaleMode: 'forearmCuff',
    });

    // Bare hands & 5x3 fingers
    attachPart(hand, wristCapGeo, materials.skin, { sx: 0.72, sy: 0.9, sz: 1.05, scaleMode: 'hand' });
    attachPart(hand, palmGeo, materials.skin, { sx: 1.0, sy: 1.0, sz: 1.0, scaleMode: 'hand' });

    FINGER_SPECS.forEach((f, fIdx) => {
      const f1 = registerBone(
        `${side}Hand${f.name}1`,
        hand,
        sign * f.x,
        f.y,
        f.z,
        f.rotX,
        0,
        sign * f.rotZ,
      );
      const r1 = f.radius * 0.96;
      attachPart(f1, unitSphereGeo, materials.skin, { sx: r1, sy: r1, sz: r1, scaleMode: 'hand' });
      attachPart(f1, fingerPhalanxGeos[fIdx][0], materials.skin, { scaleMode: 'hand' });

      const f2 = registerBone(`${side}Hand${f.name}2`, f1, 0, -f.lengths[0], 0);
      const r2 = f.radius * 0.87;
      attachPart(f2, unitSphereGeo, materials.skin, { sx: r2, sy: r2, sz: r2, scaleMode: 'hand' });
      attachPart(f2, fingerPhalanxGeos[fIdx][1], materials.skin, { scaleMode: 'hand' });

      const f3 = registerBone(`${side}Hand${f.name}3`, f2, 0, -f.lengths[1], 0);
      const r3 = f.radius * 0.76;
      attachPart(f3, unitSphereGeo, materials.skin, { sx: r3, sy: r3, sz: r3, scaleMode: 'hand' });
      attachPart(f3, fingerPhalanxGeos[fIdx][2], materials.skin, { scaleMode: 'hand' });
    });
  }

  // Trousers + Shoes (Left = +X, Right = -X)
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    const upLeg = registerBone(
      `${side}UpLeg`,
      hips,
      sign * 0.48,
      0,
      0,
      0,
      0,
      sign * BASE_SPEC.aPoseLegAngle,
    );
    const leg = registerBone(`${side}Leg`, upLeg, 0, -BASE_SPEC.thighLen, 0);
    const foot = registerBone(`${side}Foot`, leg, 0, -BASE_SPEC.shinLen, 0, 0, 0, -sign * BASE_SPEC.aPoseLegAngle);

    attachPart(upLeg, trouserThighGeo, materials.trousers, { sx: 1.0, sy: 1.0, sz: 1.05, scaleMode: 'thigh' });
    attachPart(leg, trouserKneeCapGeo, materials.trousers, { sx: 0.98, sy: 1.0, sz: 1.02, scaleMode: 'limbThickness' });
    attachPart(leg, trouserShinGeo, materials.trousers, { sx: 1.0, sy: 1.0, sz: 1.04, scaleMode: 'shin' });
    attachPart(foot, sockCollarGeo, materials.trousers, { y: -0.04, scaleMode: 'foot' });
    attachPart(foot, shoeUpperGeo, materials.shoes, { scaleMode: 'foot' });
    attachPart(foot, shoeSoleGeo, materials.sole, { scaleMode: 'foot' });
  }

  // Real SkeletonHelper over Hips hierarchy
  const skeletonHelper = new THREE.SkeletonHelper(hips);
  skeletonHelper.name = 'StudioMannequinSkeleton';
  skeletonHelper.visible = false;
  skeletonHelper.renderOrder = 25;
  const skelMats = Array.isArray(skeletonHelper.material)
    ? skeletonHelper.material
    : [skeletonHelper.material];
  for (const m of skelMats) {
    m.depthTest = false;
    m.transparent = true;
    m.opacity = 0.92;
  }

  let currentProps = { ...MANNEQUIN_DEFAULTS };

  function applyAppearanceInternal(next) {
    const styleKey = HAIR_STYLES.some((s) => s.id === next?.hairStyle)
      ? next.hairStyle
      : CHARACTER_APPEARANCE_DEFAULTS.hairStyle;

    currentAppearance = {
      preset: typeof next?.preset === 'string' ? next.preset : '',
      hairStyle: styleKey,
      skinColor: normalizeHex(next?.skinColor, CHARACTER_APPEARANCE_DEFAULTS.skinColor),
      hairColor: normalizeHex(next?.hairColor, CHARACTER_APPEARANCE_DEFAULTS.hairColor),
      shirtColor: normalizeHex(next?.shirtColor, CHARACTER_APPEARANCE_DEFAULTS.shirtColor),
      waistcoatColor: normalizeHex(next?.waistcoatColor, CHARACTER_APPEARANCE_DEFAULTS.waistcoatColor),
      bowTieColor: normalizeHex(next?.bowTieColor, CHARACTER_APPEARANCE_DEFAULTS.bowTieColor),
      trousersColor: normalizeHex(next?.trousersColor, CHARACTER_APPEARANCE_DEFAULTS.trousersColor),
      shoesColor: normalizeHex(next?.shoesColor, CHARACTER_APPEARANCE_DEFAULTS.shoesColor),
    };

    materials.skin.color.set(currentAppearance.skinColor);
    materials.hair.color.set(currentAppearance.hairColor);
    materials.shirt.color.set(currentAppearance.shirtColor);
    materials.waistcoat.color.set(currentAppearance.waistcoatColor);
    materials.bowTie.color.set(currentAppearance.bowTieColor);
    materials.trousers.color.set(currentAppearance.trousersColor);
    materials.shoes.color.set(currentAppearance.shoesColor);

    // Harmonize lip tone subtly with skin color so face looks natural across skin shades
    materials.lip.color.set(currentAppearance.skinColor).multiplyScalar(0.72);

    for (const [key, grp] of Object.entries(hairStyleGroups)) {
      grp.visible = key === currentAppearance.hairStyle;
    }
  }

  function applyJointRotationInternal(jointName) {
    const bone = bones[jointName];
    const rest = restEulers[jointName];
    const off = poseOffsets[jointName];
    if (!bone || !rest || !off) return;
    bone.rotation.set(
      rest.x + THREE.MathUtils.degToRad(off.xDeg),
      rest.y + THREE.MathUtils.degToRad(off.yDeg),
      rest.z + THREE.MathUtils.degToRad(off.zDeg),
      'XYZ',
    );
  }

  function refreshMatrices() {
    root.updateMatrixWorld(true);
    skeletonHelper.updateMatrixWorld(true);
  }

  function applyProportions(nextProps) {
    currentProps = {
      heightCm: THREE.MathUtils.clamp(Number(nextProps?.heightCm ?? MANNEQUIN_DEFAULTS.heightCm), 145, 210),
      shoulderWidth: THREE.MathUtils.clamp(Number(nextProps?.shoulderWidth ?? MANNEQUIN_DEFAULTS.shoulderWidth), 0.75, 1.35),
      bodyThickness: THREE.MathUtils.clamp(Number(nextProps?.bodyThickness ?? MANNEQUIN_DEFAULTS.bodyThickness), 0.7, 1.45),
      armLength: THREE.MathUtils.clamp(Number(nextProps?.armLength ?? MANNEQUIN_DEFAULTS.armLength), 0.75, 1.3),
      legLength: THREE.MathUtils.clamp(Number(nextProps?.legLength ?? MANNEQUIN_DEFAULTS.legLength), 0.75, 1.3),
    };

    const hScale = currentProps.heightCm / MANNEQUIN_DEFAULTS.heightCm;
    const shScale = currentProps.shoulderWidth;
    const thickScale = currentProps.bodyThickness;
    const armScale = currentProps.armLength * hScale;
    const legScale = currentProps.legLength * hScale;

    const legCos = Math.cos(BASE_SPEC.aPoseLegAngle);
    const hipHeight =
      BASE_SPEC.ankleHeight * hScale +
      (BASE_SPEC.thighLen * legScale + BASE_SPEC.shinLen * legScale) * legCos;

    hips.position.y = hipHeight;
    spine.position.y = BASE_SPEC.spineHeight * hScale;
    spine1.position.y = BASE_SPEC.spine1Height * hScale;
    spine2.position.y = BASE_SPEC.spine2Height * hScale;
    neck.position.y = BASE_SPEC.neckYOnSpine2 * hScale;
    head.position.y = BASE_SPEC.neckHeight * hScale;

    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const clavX = BASE_SPEC.clavicleOffset * hScale * shScale;
      const armOffsetX = (BASE_SPEC.shoulderHalfWidth - BASE_SPEC.clavicleOffset) * hScale * shScale;
      bones[`${side}Shoulder`].position.set(sign * clavX, BASE_SPEC.shoulderYOnSpine2 * hScale, 0);
      bones[`${side}Arm`].position.set(sign * armOffsetX, 0, 0);
      bones[`${side}ForeArm`].position.set(0, -BASE_SPEC.upperArmLen * armScale, 0);
      bones[`${side}Hand`].position.set(0, -BASE_SPEC.forearmLen * armScale, 0);

      FINGER_SPECS.forEach((f) => {
        bones[`${side}Hand${f.name}1`].position.set(sign * f.x * armScale, f.y * armScale, f.z * armScale);
        bones[`${side}Hand${f.name}2`].position.set(0, -f.lengths[0] * armScale, 0);
        bones[`${side}Hand${f.name}3`].position.set(0, -f.lengths[1] * armScale, 0);
      });

      bones[`${side}UpLeg`].position.set(sign * 0.48 * hScale * thickScale, 0, 0);
      bones[`${side}Leg`].position.set(0, -BASE_SPEC.thighLen * legScale, 0);
      bones[`${side}Foot`].position.set(0, -BASE_SPEC.shinLen * legScale, 0);
    }

    for (const part of scalableParts) {
      const [bx, by, bz] = part.basePos;
      const [bsx, bsy, bsz] = part.baseScale;
      const mesh = part.mesh;

      switch (part.scaleMode) {
        case 'torso':
          mesh.position.set(bx * hScale * thickScale, by * hScale, bz * hScale * thickScale);
          mesh.scale.set(bsx * hScale * thickScale, bsy * hScale, bsz * hScale * thickScale);
          break;
        case 'chest':
          mesh.position.set(bx, by * hScale, bz);
          mesh.scale.set(bsx * hScale * thickScale * (0.5 + 0.5 * shScale), bsy * hScale, bsz * hScale * thickScale);
          break;
        case 'neckCollar':
          mesh.position.set(bx, by * hScale, bz * hScale * (0.7 + 0.3 * thickScale));
          mesh.scale.set(bsx * hScale * (0.7 + 0.3 * thickScale), bsy * hScale, bsz * hScale * (0.7 + 0.3 * thickScale));
          break;
        case 'neck':
          mesh.position.set(bx, by * hScale, bz);
          mesh.scale.set(bsx * hScale * (0.7 + 0.3 * thickScale), bsy * hScale, bsz * hScale * (0.7 + 0.3 * thickScale));
          break;
        case 'head':
          mesh.position.set(bx * hScale, by * hScale, bz * hScale);
          mesh.scale.set(bsx * hScale, bsy * hScale, bsz * hScale);
          break;
        case 'clavicle':
          mesh.position.set(bx, by * hScale, bz);
          mesh.scale.set(bsx * hScale * thickScale, bsy * hScale * shScale, bsz * hScale * thickScale);
          break;
        case 'limbThickness':
          mesh.position.set(bx * hScale, by * hScale, bz * hScale);
          mesh.scale.set(bsx * hScale * thickScale, bsy * hScale * thickScale, bsz * hScale * thickScale);
          break;
        case 'upperArm':
        case 'forearm':
          mesh.position.set(bx, by, bz);
          mesh.scale.set(bsx * hScale * thickScale, bsy * armScale, bsz * hScale * thickScale);
          break;
        case 'forearmCuff':
          mesh.position.set(bx * hScale * thickScale, by * armScale, bz * hScale * thickScale);
          mesh.scale.set(bsx * hScale * thickScale, bsy * armScale, bsz * hScale * thickScale);
          break;
        case 'hand':
          mesh.position.set(bx * armScale, by * armScale, bz * armScale);
          mesh.scale.set(bsx * armScale, bsy * armScale, bsz * armScale);
          break;
        case 'thigh':
        case 'shin':
          mesh.position.set(bx, by, bz);
          mesh.scale.set(bsx * hScale * thickScale, bsy * legScale, bsz * hScale * thickScale);
          break;
        case 'foot':
          mesh.position.set(bx, by * hScale, bz);
          mesh.scale.set(bsx * hScale * (0.75 + 0.25 * thickScale), bsy * hScale, bsz * hScale);
          break;
        default:
          break;
      }
    }

    refreshMatrices();

    const totalHeightUnits =
      hipHeight +
      (BASE_SPEC.spineHeight +
        BASE_SPEC.spine1Height +
        BASE_SPEC.spine2Height +
        BASE_SPEC.neckYOnSpine2 +
        BASE_SPEC.neckHeight +
        BASE_SPEC.headHeight) *
        hScale;

    return {
      totalHeightUnits,
      totalHeightCm: Math.round((totalHeightUnits / 5.6) * 100),
      hipHeightUnits: hipHeight,
    };
  }

  applyAppearanceInternal(CHARACTER_APPEARANCE_DEFAULTS);
  applyProportions(MANNEQUIN_DEFAULTS);

  return {
    group: root,
    skeletonHelper,
    bones,
    setProportions(nextProps) {
      return applyProportions(nextProps);
    },
    getProportions() {
      return { ...currentProps };
    },
    setAppearance(nextAppearance) {
      applyAppearanceInternal({ ...currentAppearance, ...(nextAppearance || {}) });
      refreshMatrices();
      return { ...currentAppearance };
    },
    getAppearance() {
      return { ...currentAppearance };
    },
    resetAppearance() {
      applyAppearanceInternal(CHARACTER_APPEARANCE_DEFAULTS);
      refreshMatrices();
      return { ...currentAppearance };
    },
    setSkeletonVisible(visible) {
      skeletonHelper.visible = Boolean(visible);
      if (skeletonHelper.visible) {
        root.updateMatrixWorld(true);
        skeletonHelper.updateMatrixWorld(true);
      }
    },
    isSkeletonVisible() {
      return skeletonHelper.visible;
    },
    getJointRotation(jointName) {
      const off = poseOffsets[jointName];
      return off ? { ...off } : { xDeg: 0, yDeg: 0, zDeg: 0 };
    },
    setJointRotation(jointName, { xDeg = 0, yDeg = 0, zDeg = 0 }) {
      if (!poseOffsets[jointName]) return;
      poseOffsets[jointName] = {
        xDeg: THREE.MathUtils.clamp(Number(xDeg) || 0, -175, 175),
        yDeg: THREE.MathUtils.clamp(Number(yDeg) || 0, -175, 175),
        zDeg: THREE.MathUtils.clamp(Number(zDeg) || 0, -175, 175),
      };
      applyJointRotationInternal(jointName);
      refreshMatrices();
    },
    setPoseMap(poseMap) {
      if (!poseMap || typeof poseMap !== 'object') return;
      for (const name of Object.keys(poseOffsets)) {
        const entry = poseMap[name];
        if (entry) {
          poseOffsets[name] = {
            xDeg: THREE.MathUtils.clamp(Number(entry.xDeg) || 0, -175, 175),
            yDeg: THREE.MathUtils.clamp(Number(entry.yDeg) || 0, -175, 175),
            zDeg: THREE.MathUtils.clamp(Number(entry.zDeg) || 0, -175, 175),
          };
        } else {
          poseOffsets[name] = { xDeg: 0, yDeg: 0, zDeg: 0 };
        }
        applyJointRotationInternal(name);
      }
      refreshMatrices();
    },
    getPoseMap() {
      const out = {};
      for (const [k, v] of Object.entries(poseOffsets)) {
        if (v.xDeg !== 0 || v.yDeg !== 0 || v.zDeg !== 0) {
          out[k] = { ...v };
        }
      }
      return out;
    },
    resetPose() {
      for (const name of Object.keys(poseOffsets)) {
        poseOffsets[name] = { xDeg: 0, yDeg: 0, zDeg: 0 };
        applyJointRotationInternal(name);
      }
      refreshMatrices();
    },
    resetProportions() {
      return applyProportions(MANNEQUIN_DEFAULTS);
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
      skeletonHelper.geometry.dispose();
      skelMats.forEach((m) => m.dispose());
    },
  };
}
