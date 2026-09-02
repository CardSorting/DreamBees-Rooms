/**
 * DreamBees Rooms - High-Octane 60 FPS Particle FX Canvas Engine
 * Renders kinetic laser beams, lightning arcs, floating embers, and shockwave rings.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  speed: number;
}

interface LightningBolt {
  segments: { x: number; y: number }[];
  color: string;
  alpha: number;
  decay: number;
}

export class HighOctaneFx {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  particles: Particle[];
  shockwaves: Shockwave[];
  lightningBolts: LightningBolt[];
  animId: number | null;
  isRunning: boolean;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.shockwaves = [];
    this.lightningBolts = [];
    this.animId = null;
    this.isRunning = false;

    this.resize();
    this.start();
  }

  resize(): void {
    if (!this.canvas) return;
    this.canvas.width = this.canvas.parentElement ? this.canvas.parentElement.clientWidth : 1200;
    this.canvas.height = this.canvas.parentElement ? this.canvas.parentElement.clientHeight : 600;
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    const loop = () => {
      if (!this.isRunning) return;
      this.updateAndDraw();
      this.animId = requestAnimationFrame(loop);
    };
    this.animId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.isRunning = false;
    if (this.animId) cancelAnimationFrame(this.animId);
  }

  // Fire kinetic laser beam from button to card
  emitLaserBeam(startX: number, startY: number, targetX: number, targetY: number, color = '#06b6d4'): void {
    for (let i = 0; i < 12; i++) {
      const progress = i / 12;
      const x = startX + (targetX - startX) * progress + (Math.random() * 16 - 8);
      const y = startY + (targetY - startY) * progress + (Math.random() * 16 - 8);
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 4,
        size: Math.random() * 4 + 2,
        color,
        alpha: 1,
        decay: 0.04 + Math.random() * 0.03
      });
    }
  }

  // Emit expanding impact shockwave ring
  emitShockwave(x: number, y: number, color = '#fbbf24'): void {
    this.shockwaves.push({
      x,
      y,
      radius: 10,
      maxRadius: 160,
      color,
      alpha: 1,
      speed: 12
    });
  }

  // Emit lightning arc between Card A and Card B
  emitLightningArc(x1: number, y1: number, x2: number, y2: number, color = '#38bdf8'): void {
    const segments: { x: number; y: number }[] = [];
    const count = 12;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = x1 + (x2 - x1) * t + (i === 0 || i === count ? 0 : (Math.random() * 40 - 20));
      const y = y1 + (y2 - y1) * t + (i === 0 || i === count ? 0 : (Math.random() * 40 - 20));
      segments.push({ x, y });
    }
    this.lightningBolts.push({
      segments,
      color,
      alpha: 1,
      decay: 0.12
    });
  }

  // Spawn high-octane flame embers
  emitEmbers(x: number, y: number, color = '#f59e0b', count = 10): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 8 - 2,
        size: Math.random() * 5 + 2,
        color,
        alpha: 1,
        decay: 0.03 + Math.random() * 0.03
      });
    }
  }

  updateAndDraw(): void {
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // 1. Draw Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += sw.speed;
      sw.alpha -= 0.045;

      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      this.ctx.strokeStyle = sw.color;
      this.ctx.lineWidth = 4 * sw.alpha;
      this.ctx.globalAlpha = sw.alpha;
      this.ctx.shadowColor = sw.color;
      this.ctx.shadowBlur = 15;
      this.ctx.stroke();
      this.ctx.restore();
    }

    // 2. Draw Lightning Bolts
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const bolt = this.lightningBolts[i];
      bolt.alpha -= bolt.decay;
      if (bolt.alpha <= 0) {
        this.lightningBolts.splice(i, 1);
        continue;
      }

      this.ctx.save();
      this.ctx.beginPath();
      bolt.segments.forEach((pt, idx) => {
        if (idx === 0) this.ctx!.moveTo(pt.x, pt.y);
        else this.ctx!.lineTo(pt.x, pt.y);
      });
      this.ctx.strokeStyle = bolt.color;
      this.ctx.lineWidth = 3;
      this.ctx.globalAlpha = bolt.alpha;
      this.ctx.shadowColor = bolt.color;
      this.ctx.shadowBlur = 20;
      this.ctx.stroke();
      this.ctx.restore();
    }

    // 3. Draw Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      this.ctx.fillStyle = p.color;
      this.ctx.globalAlpha = p.alpha;
      this.ctx.shadowColor = p.color;
      this.ctx.shadowBlur = 10;
      this.ctx.fill();
      this.ctx.restore();
    }
  }
}
