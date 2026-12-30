import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createPbrNormalTexture(
  heightSource: THREE.CanvasTexture,
  maxAniso: number,
  strength: number
): THREE.CanvasTexture {
  const source = heightSource.image as HTMLCanvasElement;
  const size = Math.min(source.width, source.height);
  if (!size) throw new Error('Cannot generate a normal map from an empty texture.');
  const [sourceCanvas, sourceCtx] = createCanvas(size);
  sourceCtx.drawImage(source, 0, 0, size, size);
  const pixels = sourceCtx.getImageData(0, 0, size, size).data;
  const [normalCanvas, normalCtx] = createCanvas(size);
  const normalPixels = normalCtx.createImageData(size, size);
  const luminance = (x: number, y: number) => {
    const index = ((y + size) % size) * size * 4 + ((x + size) % size) * 4;
    return (pixels[index] * 0.2126 + pixels[index + 1] * 0.7152 + pixels[index + 2] * 0.0722) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (luminance(x + 1, y) - luminance(x - 1, y)) * strength;
      const dy = (luminance(x, y + 1) - luminance(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const index = (y * size + x) * 4;
      normalPixels.data[index] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
      normalPixels.data[index + 1] = Math.round(((-dy / length) * 0.5 + 0.5) * 255);
      normalPixels.data[index + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      normalPixels.data[index + 3] = 255;
    }
  }
  normalCtx.putImageData(normalPixels, 0, 0);
  const texture = new THREE.CanvasTexture(normalCanvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = heightSource.wrapS;
  texture.wrapT = heightSource.wrapT;
  texture.repeat.copy(heightSource.repeat);
  texture.anisotropy = Math.min(8, maxAniso);
  return texture;
}

export function createPbrRoughnessTexture(
  sourceTexture: THREE.CanvasTexture,
  maxAniso: number,
  baseRoughness: number,
  variation: number
): THREE.CanvasTexture {
  const source = sourceTexture.image as HTMLCanvasElement;
  const size = Math.min(source.width, source.height);
  if (!size) throw new Error('Cannot generate a roughness map from an empty texture.');
  const [sourceCanvas, sourceCtx] = createCanvas(size);
  sourceCtx.drawImage(source, 0, 0, size, size);
  const pixels = sourceCtx.getImageData(0, 0, size, size).data;
  const [roughCanvas, roughCtx] = createCanvas(size);
  const roughPixels = roughCtx.createImageData(size, size);
  for (let i = 0; i < pixels.length; i += 4) {
    const luminance = (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) / 255;
    const roughness = THREE.MathUtils.clamp(baseRoughness + (luminance - 0.5) * variation, 0.5, 1);
    const value = Math.round(roughness * 255);
    roughPixels.data[i] = value;
    roughPixels.data[i + 1] = value;
    roughPixels.data[i + 2] = value;
    roughPixels.data[i + 3] = 255;
  }
  roughCtx.putImageData(roughPixels, 0, 0);
  const texture = new THREE.CanvasTexture(roughCanvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = sourceTexture.wrapS;
  texture.wrapT = sourceTexture.wrapT;
  texture.repeat.copy(sourceTexture.repeat);
  texture.anisotropy = Math.min(8, maxAniso);
  return texture;
}

/** Tileable bump/roughness noise for basalt cliffs & terrain micro-relief */
export function createRockBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 4 + rand() * 28;
    const h = 4 + rand() * 18;
    const v = Math.floor(65 + rand() * 130);
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    ctx.fillRect(x, y, w, h);
    if (x + w > size) ctx.fillRect(x - size, y, w, h);
    if (y + h > size) ctx.fillRect(x, y - size, w, h);
  }

  // Horizontal cliff strata lines
  for (let y = 0; y < size; y += 6) {
    const v = Math.floor(95 + rand() * 75);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.26)`;
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 8);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Subtle repeating dragon scale bump texture */
export function createDragonScaleBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, size, size);

  const cols = 10;
  const rows = 12;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
      const cy = r * ch;
      const grad = ctx.createRadialGradient(cx, cy - ch * 0.12, cw * 0.08, cx, cy, cw * 0.62);
      grad.addColorStop(0, '#dedede');
      grad.addColorStop(0.7, '#808080');
      grad.addColorStop(1, '#262626');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, cw * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Timber plank texture for Viking roofs, docks, and Great Hall */
export function createWoodTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#6c4930';
  ctx.fillRect(0, 0, size, size);

  let seed = 4421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const planks = 8;
  const pw = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = 0.86 + rand() * 0.28;
    const r = Math.min(255, Math.floor(108 * shade));
    const g = Math.min(255, Math.floor(72 * shade));
    const b = Math.min(255, Math.floor(46 * shade));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(i * pw, 0, pw - 2, size);

    ctx.strokeStyle = 'rgba(28, 16, 10, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(i * pw + pw - 1, 0);
    ctx.lineTo(i * pw + pw - 1, size);
    ctx.stroke();

    for (let s = 0; s < 14; s++) {
      ctx.strokeStyle = `rgba(40,22,12,${0.08 + rand() * 0.14})`;
      ctx.lineWidth = 1;
      const lx = i * pw + rand() * (pw - 3);
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx + (rand() - 0.5) * 3, size);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Soft glowing radial sprite for particles, embers, spray & fire */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Vertical striped Viking sail texture */
export function createSailTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  const stripes = 6;
  const sw = size / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#9e3426' : '#dfd2b8';
    ctx.fillRect(i * sw, 0, sw + 1, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

/** Sculpted multi-lobe volumetric cumulus cloud texture with sunlit crown & soft shadow underside */
export function createCloudPuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.clearRect(0, 0, size, size);

  // Soft shadowed base lobes first (depth layering)
  const baseLobes: Array<[number, number, number, number]> = [
    [128, 152, 74, 0.78],
    [76, 158, 56, 0.68],
    [182, 156, 58, 0.66],
    [52, 166, 40, 0.45],
    [206, 166, 40, 0.44],
  ];
  for (const [cx, cy, r, alpha] of baseLobes) {
    const grad = ctx.createRadialGradient(cx, cy - r * 0.2, r * 0.06, cx, cy, r);
    grad.addColorStop(0, `rgba(218, 224, 234, ${alpha})`);
    grad.addColorStop(0.58, `rgba(198, 206, 220, ${alpha * 0.56})`);
    grad.addColorStop(1, 'rgba(190, 200, 214, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit billowing cumulus crown lobes on top
  const crownLobes: Array<[number, number, number, number]> = [
    [126, 106, 62, 0.92],
    [92, 122, 52, 0.85],
    [164, 120, 54, 0.86],
    [114, 88, 42, 0.82],
    [146, 94, 40, 0.78],
    [68, 140, 38, 0.65],
    [192, 138, 38, 0.62],
  ];
  for (const [cx, cy, r, alpha] of crownLobes) {
    const grad = ctx.createRadialGradient(cx - r * 0.1, cy - r * 0.24, r * 0.06, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.55, `rgba(252, 248, 242, ${alpha * 0.62})`);
    grad.addColorStop(1, 'rgba(248, 244, 238, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gentle horizontal feather fade on bottom edge so cloud decks sit cinematically flat
  const fadeBottom = ctx.createLinearGradient(0, 162, 0, 244);
  fadeBottom.addColorStop(0, 'rgba(0,0,0,0)');
  fadeBottom.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = fadeBottom;
  ctx.fillRect(0, 162, size, 94);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft volumetric diagonal sun-shaft / God Ray gradient texture with subtle crepuscular streaks */
export function createGodRayTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft wide main beam
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0, 'rgba(255, 244, 208, 0.72)');
  vert.addColorStop(0.32, 'rgba(255, 228, 178, 0.42)');
  vert.addColorStop(0.76, 'rgba(255, 212, 152, 0.14)');
  vert.addColorStop(1, 'rgba(255, 210, 150, 0)');
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);

  // Subtle brighter internal sun streaks
  for (const [cx, sw, alpha] of [[86, 28, 0.34], [134, 42, 0.42], [176, 24, 0.28]] as const) {
    const sg = ctx.createLinearGradient(cx - sw, 0, cx + sw, 0);
    sg.addColorStop(0, 'rgba(255,248,220,0)');
    sg.addColorStop(0.5, `rgba(255,248,220,${alpha})`);
    sg.addColorStop(1, 'rgba(255,248,220,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(cx - sw, 0, sw * 2, h * 0.88);
  }

  // Soft lateral Gaussian fade
  const horiz = ctx.createLinearGradient(0, 0, w, 0);
  horiz.addColorStop(0, 'rgba(0,0,0,1)');
  horiz.addColorStop(0.24, 'rgba(0,0,0,0)');
  horiz.addColorStop(0.76, 'rgba(0,0,0,0)');
  horiz.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Overlapping weathered Norse timber shingle roof texture */
export function createRoofShingleTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#383024';
  ctx.fillRect(0, 0, size, size);

  let seed = 8291;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 10;
  const cols = 8;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const shade = 0.78 + rand() * 0.42;
      const moss = rand() > 0.76 ? 18 : 0;
      const red = Math.min(255, Math.floor(68 * shade));
      const grn = Math.min(255, Math.floor(58 * shade + moss));
      const blu = Math.min(255, Math.floor(42 * shade));
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fillRect(c * cw + offset, r * rh, cw - 2, rh - 2);

      // Subtle overlapping shadow under shingle lip
      ctx.fillStyle = 'rgba(12,10,8,0.48)';
      ctx.fillRect(c * cw + offset, (r + 1) * rh - 3, cw, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Stacked Nordic slate & granite stone masonry texture for Great Hall, Arena & Statues */
export function createStoneWallTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#2d3338';
  ctx.fillRect(0, 0, size, size);

  let seed = 6109;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(r % 2) * 20;
    while (x < size) {
      const w = 28 + rand() * 32;
      const v = 64 + Math.floor(rand() * 44);
      const moss = rand() > 0.8 ? 14 : 0;
      ctx.fillStyle = `rgb(${v},${v + moss + 2},${v + 6})`;
      ctx.fillRect(x + 2, r * rh + 2, w - 3, rh - 3);
      x += w;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Deep obsidian dragon scale albedo with subtle emerald-indigo iridescent sheen */
export function createDragonScaleAlbedoTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, size, size);

  const cols = 10;
  const rows = 12;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
      const cy = r * ch;
      const grad = ctx.createRadialGradient(cx, cy - ch * 0.14, cw * 0.05, cx, cy, cw * 0.6);
      grad.addColorStop(0, '#222d3e');
      grad.addColorStop(0.55, '#111722');
      grad.addColorStop(1, '#070a0f');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, cw * 0.54, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

