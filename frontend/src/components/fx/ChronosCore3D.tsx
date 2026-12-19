import { useEffect, useRef } from 'react';

export type CoreVariant = 'core' | 'helix' | 'cubes' | 'lock' | 'key';

interface Point3D {
  x: number;
  y: number;
  z: number;
  nx: number; // surface normal for real directional lighting
  ny: number;
  nz: number;
  size: number;
  colorIdx: 0 | 1 | 2 | 3; // 0=ice/white, 1=cyan, 2=cobalt, 3=violet
  phase: number;
}

function norm3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function generateSculpture(variant: CoreVariant): Point3D[] {
  const pts: Point3D[] = [];

  if (variant === 'core') {
    // Volumetric Trefoil Knot tube with real Frenet frame normals (tuned for silky 60fps)
    const uSteps = 96;
    const vSteps = 12;
    const tubeR = 0.28;
    for (let i = 0; i < uSteps; i++) {
      const u = (i / uSteps) * Math.PI * 2;
      const du = 0.01;
      const pos = (t: number) => [
        (Math.sin(t) + 2 * Math.sin(2 * t)) * 0.42,
        (Math.cos(t) - 2 * Math.cos(2 * t)) * 0.42,
        -Math.sin(3 * t) * 0.46,
      ];
      const [cx, cy, cz] = pos(u);
      const [nx0, ny0, nz0] = pos(u + du);
      const [tx, ty, tz] = norm3(nx0 - cx, ny0 - cy, nz0 - cz);

      // Build orthonormal basis around tangent
      const upX = Math.abs(ty) < 0.9 ? 0 : 1;
      const upY = Math.abs(ty) < 0.9 ? 1 : 0;
      const upZ = 0;
      let [bx, by, bz] = norm3(ty * upZ - tz * upY, tz * upX - tx * upZ, tx * upY - ty * upX);
      const [ox, oy, oz] = norm3(ty * bz - tz * by, tz * bx - tx * bz, tx * by - ty * bx);

      for (let j = 0; j < vSteps; j++) {
        const v = (j / vSteps) * Math.PI * 2 + (i % 2) * (Math.PI / vSteps);
        const cv = Math.cos(v);
        const sv = Math.sin(v);
        const nx = ox * cv + bx * sv;
        const ny = oy * cv + by * sv;
        const nz = oz * cv + bz * sv;
        const jitter = 0.96 + Math.sin(i * 12.9 + j * 7.3) * 0.04;
        const px = cx + nx * tubeR * jitter;
        const py = cy + ny * tubeR * jitter;
        const pz = cz + nz * tubeR * jitter;
        pts.push({
          x: px,
          y: py,
          z: pz,
          nx,
          ny,
          nz,
          size: 0.72 + (j % 3 === 0 ? 0.35 : 0),
          colorIdx: (i % 5 === 0 ? 0 : j % 3 === 0 ? 1 : i % 2 === 0 ? 2 : 3) as 0 | 1 | 2 | 3,
          phase: u * 2 + v,
        });
      }
    }

    // Inner glowing nucleus sphere
    for (let i = 0; i < 240; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 240);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      const r = 0.32;
      pts.push({
        x: nx * r,
        y: ny * r,
        z: nz * r,
        nx,
        ny,
        nz,
        size: 0.85,
        colorIdx: i % 3 === 0 ? 0 : 1,
        phase: i * 0.2,
      });
    }

    // Delicate tilted orbital ring
    for (let i = 0; i < 280; i++) {
      const a = (i / 280) * Math.PI * 2;
      const r = 1.62 + (Math.sin(a * 9) * 0.02);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.26;
      const z = Math.sin(a) * r * 0.96;
      const [nx, ny, nz] = norm3(x, y, z);
      pts.push({ x, y, z, nx, ny, nz, size: 0.55, colorIdx: i % 6 === 0 ? 0 : 2, phase: a });
    }
  } else if (variant === 'helix') {
    // High-density double DNA helix with glowing twisted ribbons & crisp rungs
    const turns = 3.2;
    const total = 420;
    const radius = 0.72;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const angle = t * Math.PI * 2 * turns;
      const y = (t - 0.5) * 2.9;

      for (const strand of [0, 1]) {
        const phi = angle + strand * Math.PI;
        // Multiple sub-particles per strand slice to create a thick sculpted ribbon
        for (let k = 0; k < 3; k++) {
          const offset = (k - 1) * 0.055;
          const r = radius + offset;
          const x = Math.cos(phi) * r;
          const z = Math.sin(phi) * r;
          const [nx, ny, nz] = norm3(Math.cos(phi), 0.15, Math.sin(phi));
          pts.push({
            x,
            y: y + Math.sin(k * 2.1) * 0.02,
            z,
            nx,
            ny,
            nz,
            size: k === 1 ? 1.05 : 0.7,
            colorIdx: strand === 0 ? (k === 1 ? 0 : 1) : (k === 1 ? 2 : 3),
            phase: angle + k,
          });
        }
      }

      // Base-pair connecting rungs every 14 slices
      if (i % 14 === 0) {
        const x1 = Math.cos(angle) * radius;
        const z1 = Math.sin(angle) * radius;
        const x2 = Math.cos(angle + Math.PI) * radius;
        const z2 = Math.sin(angle + Math.PI) * radius;
        for (let s = 1; s <= 15; s++) {
          const f = s / 16;
          const px = x1 + (x2 - x1) * f;
          const pz = z1 + (z2 - z1) * f;
          const [nx, ny, nz] = norm3(px, 0.2, pz);
          pts.push({
            x: px,
            y,
            z: pz,
            nx,
            ny,
            nz,
            size: 0.68,
            colorIdx: f < 0.5 ? 1 : 3,
            phase: f * Math.PI,
          });
        }
      }
    }
  } else if (variant === 'cubes') {
    // 3 chained translucent holographic ledger cubes with crisp face lattices & edges
    const centers: Array<[number, number, number]> = [
      [-1.18, 0.08, 0.12],
      [0, -0.06, 0],
      [1.18, 0.08, -0.12],
    ];
    const half = 0.42;

    centers.forEach(([cx, cy, cz], cIdx) => {
      // Face grids
      const grid = 8;
      for (let a = 0; a <= grid; a++) {
        for (let b = 0; b <= grid; b++) {
          const u = (a / grid) * 2 - 1;
          const v = (b / grid) * 2 - 1;
          const isEdge = a === 0 || a === grid || b === 0 || b === grid;
          const faces: Array<[number, number, number, number, number, number]> = [
            [u * half, v * half, half, 0, 0, 1],
            [u * half, v * half, -half, 0, 0, -1],
            [half, u * half, v * half, 1, 0, 0],
            [-half, u * half, v * half, -1, 0, 0],
            [u * half, half, v * half, 0, 1, 0],
            [u * half, -half, v * half, 0, -1, 0],
          ];
          for (const [fx, fy, fz, nx, ny, nz] of faces) {
            if (!isEdge && (a + b) % 2 !== 0) continue;
            pts.push({
              x: cx + fx,
              y: cy + fy,
              z: cz + fz,
              nx,
              ny,
              nz,
              size: isEdge ? 0.95 : 0.55,
              colorIdx: isEdge ? (cIdx === 1 ? 0 : 1) : (cIdx === 2 ? 3 : 2),
              phase: a + b + cIdx,
            });
          }
        }
      }
    });

    // Luminous chain links between the cubes
    for (let i = 0; i < 45; i++) {
      const f = i / 44;
      const x1 = -0.76 + f * 0.34;
      const x2 = 0.42 + f * 0.34;
      pts.push({ x: x1, y: 0.01, z: 0.06, nx: 0, ny: 1, nz: 0, size: 0.8, colorIdx: i % 3 === 0 ? 0 : 1, phase: f * 6 });
      pts.push({ x: x2, y: 0.01, z: -0.06, nx: 0, ny: 1, nz: 0, size: 0.8, colorIdx: i % 3 === 0 ? 0 : 3, phase: f * 6 + 1 });
    }
  } else if (variant === 'lock') {
    // High-density sculpted 3D padlock (Veriq auth visual craft)
    // Smooth tubular U-shackle
    const shackleSegs = 68;
    const ringSegs = 12;
    for (let i = 0; i <= shackleSegs; i++) {
      const t = i / shackleSegs;
      let cx = 0, cy = 0, cz = 0;
      let tx = 0, ty = 1;
      if (t < 0.22) {
        const f = t / 0.22;
        cx = -0.5;
        cy = 0.02 - f * 0.45;
        tx = 0; ty = -1;
      } else if (t <= 0.78) {
        const a = Math.PI + ((t - 0.22) / 0.56) * Math.PI;
        cx = Math.cos(a) * 0.5;
        cy = -0.43 + Math.sin(a) * 0.52;
        tx = -Math.sin(a); ty = Math.cos(a);
      } else {
        const f = (t - 0.78) / 0.22;
        cx = 0.5;
        cy = -0.43 + f * 0.45;
        tx = 0; ty = 1;
      }
      const [bx, by] = norm3(-ty, tx, 0);
      for (let j = 0; j < ringSegs; j++) {
        const v = (j / ringSegs) * Math.PI * 2;
        const r = 0.11;
        const nx = bx * Math.cos(v);
        const ny = by * Math.cos(v);
        const nz = Math.sin(v);
        pts.push({
          x: cx + nx * r,
          y: cy + ny * r,
          z: cz + nz * r,
          nx,
          ny,
          nz,
          size: 0.78,
          colorIdx: j % 4 === 0 ? 0 : 1,
          phase: t * 8 + v,
        });
      }
    }

    // Rounded beveled lock body surface
    const bw = 0.82;
    const bh = 0.68;
    const bd = 0.34;
    const cyBody = 0.52;
    for (let xi = -14; xi <= 14; xi++) {
      for (let yi = -11; yi <= 11; yi++) {
        const u = xi / 14;
        const v = yi / 11;
        // Soft corner rounding
        const corner = Math.max(0, Math.abs(u) - 0.72) ** 2 + Math.max(0, Math.abs(v) - 0.72) ** 2;
        if (corner > 0.11) continue;

        const isBorder = Math.abs(xi) >= 13 || Math.abs(yi) >= 10;
        // Keyhole cutout on front face
        const inKeyCircle = Math.hypot(u * 0.9, v + 0.12) < 0.17;
        const inKeyStem = Math.abs(u) < 0.08 && v > -0.1 && v < 0.36;
        const x = u * bw;
        const y = cyBody + v * bh;

        // Front & back faces
        if (!inKeyCircle && !inKeyStem) {
          pts.push({
            x, y, z: bd,
            nx: u * 0.25, ny: v * 0.25, nz: 0.96,
            size: isBorder ? 0.9 : 0.62,
            colorIdx: isBorder ? 1 : (Math.abs(xi + yi) % 3 === 0 ? 2 : 3),
            phase: u * 3 + v * 2,
          });
        } else {
          // Luminous cyan keyhole rim
          const dist = Math.hypot(u * 0.9, v + 0.12);
          if (Math.abs(dist - 0.15) < 0.05 || (inKeyStem && Math.abs(u) > 0.045)) {
            pts.push({ x, y, z: bd + 0.02, nx: 0, ny: 0, nz: 1, size: 1.05, colorIdx: 0, phase: 0 });
          }
        }
        pts.push({
          x, y, z: -bd,
          nx: u * 0.25, ny: v * 0.25, nz: -0.96,
          size: isBorder ? 0.8 : 0.5,
          colorIdx: isBorder ? 2 : 3,
          phase: u * 2 - v,
        });

        // Side walls
        if (isBorder) {
          for (let zi = -3; zi <= 3; zi++) {
            const z = (zi / 3) * bd;
            const [nx, ny, nz] = norm3(u, v, 0);
            pts.push({ x, y, z, nx, ny, nz, size: 0.68, colorIdx: zi === 0 ? 0 : 2, phase: z });
          }
        }
      }
    }
  } else {
    // Sculpted 3D ornate forensic key (for Final CTA)
    // Torus bow ring
    for (let i = 0; i < 90; i++) {
      const u = (i / 90) * Math.PI * 2;
      const cx = -0.82 + Math.cos(u) * 0.48;
      const cy = Math.sin(u) * 0.48;
      for (let j = 0; j < 10; j++) {
        const v = (j / 10) * Math.PI * 2;
        const r = 0.11;
        const nx = Math.cos(u) * Math.cos(v);
        const ny = Math.sin(u) * Math.cos(v);
        const nz = Math.sin(v);
        pts.push({
          x: cx + nx * r,
          y: cy + ny * r,
          z: nz * r,
          nx, ny, nz,
          size: 0.82,
          colorIdx: j % 3 === 0 ? 0 : 1,
          phase: u + v,
        });
      }
    }
    // Shaft cylinder
    for (let i = 0; i < 65; i++) {
      const t = i / 64;
      const x = -0.28 + t * 1.56;
      for (let j = 0; j < 10; j++) {
        const v = (j / 10) * Math.PI * 2;
        const r = 0.085;
        const ny = Math.cos(v);
        const nz = Math.sin(v);
        pts.push({
          x, y: ny * r, z: nz * r,
          nx: 0, ny, nz,
          size: 0.72,
          colorIdx: t > 0.6 ? 2 : 1,
          phase: t * 5 + v,
        });
      }
    }
    // Precision teeth
    for (const [tx, th] of [[0.72, 0.34], [0.92, 0.24], [1.1, 0.42]] as const) {
      for (let yi = 0; yi < 10; yi++) {
        const y = 0.08 + (yi / 9) * th;
        for (const z of [-0.055, 0, 0.055]) {
          pts.push({ x: tx, y, z, nx: 0, ny: 1, nz: z > 0 ? 0.8 : -0.8, size: 0.85, colorIdx: yi > 6 ? 0 : 3, phase: tx + y });
          pts.push({ x: tx + 0.08, y, z, nx: 0.6, ny: 0.8, nz: 0, size: 0.75, colorIdx: 2, phase: tx + y });
        }
      }
    }
  }

  return pts;
}

// Pre-render a silky soft radial glow sprite once (massive FPS boost + WebGL-like bloom)
function createGlowSprite(hex: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.22, hex);
  grad.addColorStop(0.55, `${hex}44`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 48, 48);
  return c;
}

const SPRITE_COLORS = ['#e0f2fe', '#22d3ee', '#4a68ff', '#a78bfa'];

export function ChronosCore3D({
  variant = 'core',
  className = '',
}: {
  variant?: CoreVariant;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const points = generateSculpture(variant);
    const sprites = SPRITE_COLORS.map(createGlowSprite);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Ambient background stardust
    const dust = Array.from({ length: 55 }, (_, i) => ({
      x: (Math.sin(i * 78.233) * 0.5 + 0.5) * 2 - 1,
      y: (Math.sin(i * 45.164) * 0.5 + 0.5) * 2 - 1,
      z: (Math.sin(i * 19.713) * 0.5 + 0.5) * 2 - 1,
      s: 0.4 + (i % 4) * 0.22,
      c: (i % 4) as 0 | 1 | 2 | 3,
      p: i * 0.7,
    }));

    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let targetYaw = 0;
    let targetPitch = 0;
    let yaw = 0;
    let pitch = 0;
    let autoAngle = variant === 'lock' ? -0.32 : 0;
    let tTime = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    };

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      targetYaw = ((e.clientX - (rect.left + rect.width / 2)) / window.innerWidth) * 1.15;
      targetPitch = ((e.clientY - (rect.top + rect.height / 2)) / window.innerHeight) * 0.7;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    // Fixed directional key light
    const [lx, ly, lz] = norm3(0.55, -0.55, -0.75);

    // Pre-allocate projection pool to eliminate per-frame GC stalls
    const projected = points.map((p) => ({
      sx: 0,
      sy: 0,
      z: 0,
      lum: 0,
      size: p.size,
      colorIdx: p.colorIdx,
    }));

    let inView = true;
    let running = false;

    const scheduleNext = () => {
      if (!reduced && inView && !document.hidden) {
        running = true;
        raf = requestAnimationFrame(renderFrame);
      } else {
        running = false;
      }
    };

    const renderFrame = () => {
      running = false;
      if (width === 0 || height === 0) {
        scheduleNext();
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, width, height);

      if (!reduced) {
        tTime += 0.016;
        autoAngle += variant === 'lock' ? 0.004 : 0.0052;
      }

      yaw += (targetYaw - yaw) * 0.055;
      pitch += (targetPitch - pitch) * 0.055;

      const ay = variant === 'lock' ? Math.sin(autoAngle) * 0.42 + yaw * 0.65 : autoAngle + yaw;
      const ax = (variant === 'helix' ? 0.14 : 0.22) + pitch * 0.7;
      const cy = Math.cos(ay), sy = Math.sin(ay);
      const cx = Math.cos(ax), sx = Math.sin(ax);
      const scale = Math.min(width, height) * (variant === 'key' ? 0.34 : variant === 'cubes' ? 0.32 : 0.3);
      const fov = 4.6;

      // Ambient volumetric backlight glow
      const halo = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, scale * 1.75);
      halo.addColorStop(0, 'rgba(74, 104, 255, 0.20)');
      halo.addColorStop(0.45, 'rgba(34, 211, 238, 0.09)');
      halo.addColorStop(0.75, 'rgba(139, 92, 246, 0.04)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      // Additive bloom pass for crisp museum-grade glow
      ctx.globalCompositeOperation = 'lighter';

      // Draw subtle ambient stardust first
      for (const d of dust) {
        const dx = d.x * 2.1 + Math.sin(tTime * 0.3 + d.p) * 0.08;
        const dy = d.y * 1.8 + Math.cos(tTime * 0.25 + d.p) * 0.08;
        const sxp = width / 2 + dx * scale * 0.85;
        const syp = height / 2 + dy * scale * 0.85;
        const r = 4 * d.s;
        ctx.globalAlpha = 0.18 + Math.sin(tTime * 1.2 + d.p) * 0.08;
        ctx.drawImage(sprites[d.c], sxp - r, syp - r, r * 2, r * 2);
      }

      // Project into pre-allocated pool (no per-frame allocations)
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const out = projected[i];
        const breathe = reduced ? 0 : Math.sin(tTime * 1.4 + p.phase) * 0.012;
        const px = p.x * (1 + breathe);
        const py = p.y * (1 + breathe);
        const pz = p.z * (1 + breathe);

        // Rotate position
        const x1 = px * cy - pz * sy;
        const z1 = px * sy + pz * cy;
        const y2 = py * cx - z1 * sx;
        const z2 = py * sx + z1 * cx;

        // Rotate surface normal for true directional Lambertian shading
        const nx1 = p.nx * cy - p.nz * sy;
        const nz1 = p.nx * sy + p.nz * cy;
        const ny2 = p.ny * cx - nz1 * sx;
        const nz2 = p.ny * sx + nz1 * cx;

        const ndl = Math.max(0.18, -(nx1 * lx + ny2 * ly + nz2 * lz));
        const rim = Math.pow(1 - Math.abs(nz2), 2.2) * 0.55;
        const persp = fov / (fov + z2 + 2.0);

        out.sx = width / 2 + x1 * scale * persp;
        out.sy = height / 2 + y2 * scale * persp;
        out.z = z2;
        out.lum = Math.min(1, (ndl * 0.72 + rim + 0.16) * persp * 1.15);
        out.size = p.size * persp;
        out.colorIdx = p.colorIdx;
      }

      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        const spriteR = Math.max(2.6, 6.2 * p.size);
        ctx.globalAlpha = Math.max(0.1, Math.min(0.95, p.lum));
        ctx.drawImage(sprites[p.colorIdx], p.sx - spriteR, p.sy - spriteR, spriteR * 2, spriteR * 2);
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      scheduleNext();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        if (inView && !running && !reduced && !document.hidden) {
          scheduleNext();
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden && inView && !running && !reduced) {
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    renderFrame();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`h-full w-full ${className}`}
    />
  );
}
