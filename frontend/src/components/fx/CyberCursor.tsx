import { useEffect, useRef } from 'react';

interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

export function CyberCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    document.body.classList.add('has-cyber-cursor');

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = window.innerWidth;
    let h = window.innerHeight;

    const resizeCanvas = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const mouse = { x: w / 2, y: h / 2, active: false };
    const pos = { x: w / 2, y: h / 2, vx: 0, vy: 0 };

    let hovering = false;
    let pressing = false;
    let raf = 0;
    let angle = 0;
    let radius = 14;
    let hoverMix = 0;
    let lastTrailX = mouse.x;
    let lastTrailY = mouse.y;

    const trail: TrailPoint[] = [];
    const ripples: Ripple[] = [];

    const isInteractive = (el: HTMLElement | null) =>
      Boolean(
        el?.closest(
          'a, button, [role="button"], input, select, textarea, label, .cursor-interactive'
        )
      );

    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
      hovering = isInteractive(e.target as HTMLElement | null);

      const dx = mouse.x - lastTrailX;
      const dy = mouse.y - lastTrailY;
      if (dx * dx + dy * dy > 16) {
        trail.push({ x: mouse.x, y: mouse.y, life: 1 });
        if (trail.length > 22) trail.shift();
        lastTrailX = mouse.x;
        lastTrailY = mouse.y;
      }
    };

    const onDown = (e: MouseEvent) => {
      pressing = true;
      if (mouse.active) {
        ripples.push({ x: e.clientX, y: e.clientY, r: 8, alpha: 0.72 });
      }
    };

    const onUp = () => {
      pressing = false;
    };

    const onLeave = () => {
      mouse.active = false;
    };

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown, { passive: true });
    window.addEventListener('mouseup', onUp, { passive: true });
    document.addEventListener('mouseleave', onLeave);

    const draw = () => {
      if (document.hidden) {
        raf = requestAnimationFrame(draw);
        return;
      }
      ctx.clearRect(0, 0, w, h);

      // Fast, responsive spring follow so the reticle stays centered on the real cursor
      const spring = 0.36;
      const damping = 0.62;
      pos.vx = (pos.vx + (mouse.x - pos.x) * spring) * damping;
      pos.vy = (pos.vy + (mouse.y - pos.y) * spring) * damping;
      pos.x += pos.vx;
      pos.y += pos.vy;

      const targetHover = hovering ? 1 : 0;
      hoverMix += (targetHover - hoverMix) * 0.16;

      const targetRadius = (hovering ? 23 : 13) * (pressing ? 0.84 : 1);
      radius += (targetRadius - radius) * 0.2;

      const speed = Math.hypot(pos.vx, pos.vy);
      angle += hovering ? 0.042 : 0.015 + Math.min(speed * 0.002, 0.03);

      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const primary = isDark ? '74, 104, 255' : '36, 72, 255';
      const accent = isDark ? '34, 211, 238' : '8, 145, 178';
      const rgb = hovering ? accent : primary;

      // 1. Ambient soft cursor spotlight aura (Veriq-style slide glow)
      if (mouse.active) {
        const glowRadius = 110 + hoverMix * 40;
        const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, glowRadius);
        grad.addColorStop(0, `rgba(${rgb}, ${isDark ? 0.1 : 0.07})`);
        grad.addColorStop(0.55, `rgba(${primary}, ${isDark ? 0.035 : 0.025})`);
        grad.addColorStop(1, `rgba(${primary}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Silky tapered slide ribbon trail
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1];
          const curr = trail[i];
          const t = i / trail.length;
          const alpha = curr.life * t * (isDark ? 0.42 : 0.32);
          if (alpha <= 0.005) continue;

          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, t * (hovering ? 2.4 : 1.9));
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // Decay trail points
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].life -= 0.055;
        if (trail[i].life <= 0) trail.splice(i, 1);
      }

      // 3. Expanding click ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 2.6;
        rp.alpha -= 0.032;
        if (rp.alpha <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accent}, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // 4. Precision reticle ring centered around real native cursor
      if (mouse.active) {
        const moveAngle = Math.atan2(pos.vy, pos.vx);
        const stretch = Math.min(speed * 0.012, 0.28);

        ctx.save();
        ctx.translate(pos.x, pos.y);
        if (speed > 0.8 && !hovering) {
          ctx.rotate(moveAngle);
          ctx.scale(1 + stretch, 1 - stretch * 0.5);
          ctx.rotate(-moveAngle);
        }

        // Rotating 4-arc segmented ring
        ctx.rotate(angle);
        ctx.strokeStyle = `rgba(${rgb}, ${(0.55 + hoverMix * 0.38).toFixed(2)})`;
        ctx.lineWidth = 1.15 + hoverMix * 0.45;
        for (let i = 0; i < 4; i++) {
          const start = i * (Math.PI / 2) + 0.18;
          ctx.beginPath();
          ctx.arc(0, 0, radius, start, start + Math.PI / 2 - 0.36);
          ctx.stroke();
        }

        // Outer dashed lock-on orbit when hovering interactive elements
        if (hoverMix > 0.08) {
          ctx.rotate(-angle * 2.15);
          ctx.strokeStyle = `rgba(${accent}, ${(hoverMix * 0.46).toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.setLineDash([2.5, 5.5]);
          ctx.beginPath();
          ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        // Always-on crisp live telemetry coordinate pop-out (Veriq-style)
        {
          const cx = String(Math.round(mouse.x)).padStart(3, '0');
          const cy = String(Math.round(mouse.y)).padStart(3, '0');
          const label = `${cx},${cy}`;
          const offsetX = pos.x > w - 110 ? -(radius + 54) : radius + 11;
          const offsetY = pos.y < 36 ? radius + 12 : -radius + 4;

          ctx.save();
          ctx.font = `${hovering ? '600 10px' : '500 9.5px'} "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillStyle = `rgba(${rgb}, ${(isDark ? 0.62 : 0.72) + hoverMix * 0.3})`;
          ctx.fillText(label, pos.x + offsetX, pos.y + offsetY);
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove('has-cyber-cursor');
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[300] hidden h-full w-full md:block"
      style={{ width: '100vw', height: '100vh' }}
    />
  );
}
