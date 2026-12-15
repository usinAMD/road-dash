import * as THREE from 'three';

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  buildingMap: THREE.CanvasTexture;
  vehicleSideMap: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  lightPoolMap: THREE.CanvasTexture;
}

export function createProceduralTextures(): ProceduralTextures {
  // 1. Damp 3-lane asphalt texture + roughness map
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;
  rctx.fillStyle = '#1c2028';
  rctx.fillRect(0, 0, 512, 512);

  // Aggregate grain + subtle tire tracks
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 26);
    rctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    rctx.fillRect(x, y, 2, 2);
  }
  for (const laneCenter of [100, 256, 412]) {
    rctx.fillStyle = 'rgba(10, 12, 16, 0.25)';
    rctx.fillRect(laneCenter - 32, 0, 18, 512);
    rctx.fillRect(laneCenter + 14, 0, 18, 512);
  }

  // Outer amber/white edge lines + dashed lane dividers (3 lanes across 9.9m width)
  rctx.fillStyle = '#d97706';
  rctx.fillRect(14, 0, 6, 512);
  rctx.fillRect(492, 0, 6, 512);

  rctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
  for (let y = 16; y < 512; y += 128) {
    rctx.fillRect(174, y, 7, 72);
    rctx.fillRect(331, y, 7, 72);
  }

  const asphaltMap = new THREE.CanvasTexture(roadCanvas);
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(1, 14);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rgctx = roughCanvas.getContext('2d')!;
  rgctx.fillStyle = '#999999';
  rgctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rad = 10 + Math.random() * 28;
    const g = rgctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, 'rgba(65, 65, 65, 0.45)');
    g.addColorStop(1, 'rgba(160, 160, 160, 0)');
    rgctx.fillStyle = g;
    rgctx.beginPath();
    rgctx.arc(x, y, rad, 0, Math.PI * 2);
    rgctx.fill();
  }
  const asphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.repeat.set(1, 14);

  // 2. City building glass curtain wall
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 512;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#111622';
  bctx.fillRect(0, 0, 256, 512);
  for (let row = 8; row < 504; row += 24) {
    for (let col = 8; col < 248; col += 24) {
      const lit = ((row * 13 + col * 7) % 11) < 5;
      if (lit) {
        const warm = (row + col) % 3 !== 0;
        bctx.fillStyle = warm ? 'rgba(253, 224, 152, 0.72)' : 'rgba(147, 210, 255, 0.62)';
      } else {
        bctx.fillStyle = '#1b2436';
      }
      bctx.fillRect(col, row, 16, 16);
    }
  }
  const buildingMap = new THREE.CanvasTexture(bCanvas);
  buildingMap.wrapS = THREE.RepeatWrapping;
  buildingMap.wrapT = THREE.RepeatWrapping;
  buildingMap.colorSpace = THREE.SRGBColorSpace;

  // 3. Vehicle side paneling & tinted windows
  const vCanvas = document.createElement('canvas');
  vCanvas.width = 512;
  vCanvas.height = 128;
  const vctx = vCanvas.getContext('2d')!;
  vctx.fillStyle = '#2d3748';
  vctx.fillRect(0, 0, 512, 128);
  vctx.fillStyle = '#1a202c';
  vctx.fillRect(0, 92, 512, 36);
  vctx.fillStyle = '#cbd5e1';
  vctx.fillRect(0, 74, 512, 5);
  for (let x = 22; x < 490; x += 68) {
    vctx.fillStyle = '#0f172a';
    vctx.fillRect(x, 22, 48, 38);
    vctx.fillStyle = 'rgba(254, 240, 178, 0.35)';
    vctx.fillRect(x + 3, 25, 42, 32);
  }
  const vehicleSideMap = new THREE.CanvasTexture(vCanvas);
  vehicleSideMap.colorSpace = THREE.SRGBColorSpace;

  // 4. Hazard chevron stripe for ramps & barriers
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256;
  hCanvas.height = 256;
  const hctx = hCanvas.getContext('2d')!;
  hctx.fillStyle = '#262b34';
  hctx.fillRect(0, 0, 256, 256);
  hctx.fillStyle = '#eab308';
  for (let i = -256; i < 512; i += 48) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 24, 0);
    hctx.lineTo(i + 152, 256);
    hctx.lineTo(i + 128, 256);
    hctx.closePath();
    hctx.fill();
  }
  const hazardMap = new THREE.CanvasTexture(hCanvas);
  hazardMap.wrapS = THREE.RepeatWrapping;
  hazardMap.wrapT = THREE.RepeatWrapping;
  hazardMap.colorSpace = THREE.SRGBColorSpace;

  // 5. Soft radial light pool for streetlamps
  const lCanvas = document.createElement('canvas');
  lCanvas.width = 128;
  lCanvas.height = 128;
  const lctx = lCanvas.getContext('2d')!;
  const grad = lctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 220, 155, 0.55)');
  grad.addColorStop(0.5, 'rgba(255, 195, 115, 0.16)');
  grad.addColorStop(1, 'rgba(255, 195, 115, 0)');
  lctx.fillStyle = grad;
  lctx.fillRect(0, 0, 128, 128);
  const lightPoolMap = new THREE.CanvasTexture(lCanvas);
  lightPoolMap.colorSpace = THREE.SRGBColorSpace;

  return {
    asphaltMap,
    asphaltRoughness,
    buildingMap,
    vehicleSideMap,
    hazardMap,
    lightPoolMap,
  };
}
