'use strict';
import { DEFAULT_METAL_CONFIG, LiquidMetalConfig, Particle, Vec2 } from "./type";

export class LiquidMetalSimulator {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly config: LiquidMetalConfig;

  private particles: Particle[] = [];
  private pointer = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    active: false,
    attract: true,
  };
  private rafId: number | null = null;
  private tiltForce: Vec2 = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, config: Partial<LiquidMetalConfig> = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context is not available.");
    }
    this.ctx = ctx;

    this.offscreen = document.createElement("canvas");
    const offCtx = this.offscreen.getContext("2d");
    if (!offCtx) {
      throw new Error("Offscreen 2D canvas context is not available.");
    }
    this.offCtx = offCtx;

    this.config = { ...DEFAULT_METAL_CONFIG, ...config };
    this.resize();
    this.resetParticles();
    this.bindEvents();
  }

  public updateConfig(partial: Partial<LiquidMetalConfig>): void {
    Object.assign(this.config, partial);
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width || this.canvas.clientWidth || 800));
    const height = Math.max(200, Math.floor(rect.height || this.canvas.clientHeight || 500));

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scale = 0.5;
    this.offscreen.width = Math.max(1, Math.floor(width * scale));
    this.offscreen.height = Math.max(1, Math.floor(height * scale));
  }

  public resetParticles(): void {
    const { width, height } = this.getLogicalSize();
    const { particleCount, smoothingRadius } = this.config;
    this.particles = [];

    const spacing = smoothingRadius * 0.42;
    const cols = Math.max(4, Math.ceil(Math.sqrt(particleCount * (width / height))));
    const startX = width * 0.5 - cols * spacing * 0.5;
    const startY = height * 0.25;

    for (let i = 0; i < particleCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const jitterX = (Math.random() - 0.5) * 3;
      const jitterY = (Math.random() - 0.5) * 3;

      this.particles.push({
        x: startX + col * spacing + jitterX,
        y: startY + row * spacing + jitterY,
        vx: (Math.random() - 0.5) * 20,
        vy: 0,
        fx: 0,
        fy: 0,
        density: this.config.restDensity,
        pressure: 0,
      });
    }
  }

  public setTiltForce(x: number, y: number): void {
    this.tiltForce.x = x;
    this.tiltForce.y = y;
  }

  public start(): void {
    if (this.rafId !== null) return;
    const loop = () => {
      this.stepSimulation();
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    window.removeEventListener("resize", this.handleResize);
  }

  private getLogicalSize(): { width: number; height: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    return {
      width: this.canvas.width / dpr,
      height: this.canvas.height / dpr,
    };
  }

  private handleResize = (): void => {
    this.resize();
  };

  private bindEvents(): void {
    window.addEventListener("resize", this.handleResize);

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = clientX - rect.left;
      const ny = clientY - rect.top;
      if (this.pointer.active) {
        this.pointer.vx = (nx - this.pointer.x) * 18;
        this.pointer.vy = (ny - this.pointer.y) * 18;
      }
      this.pointer.x = nx;
      this.pointer.y = ny;
    };

    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointer.active = true;
      this.pointer.attract = e.button !== 2;
      updatePointer(e.clientX, e.clientY);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      updatePointer(e.clientX, e.clientY);
    });

    const releasePointer = () => {
      this.pointer.active = false;
      this.pointer.vx *= 0.2;
      this.pointer.vy *= 0.2;
    };

    this.canvas.addEventListener("pointerup", releasePointer);
    this.canvas.addEventListener("pointercancel", releasePointer);
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private stepSimulation(): void {
    const { timeStep, substeps } = this.config;
    const dt = timeStep / substeps;

    for (let s = 0; s < substeps; s++) {
      this.computeDensityAndPressure();
      this.computeForces();
      this.integrate(dt);
    }

    this.pointer.vx *= 0.85;
    this.pointer.vy *= 0.85;
  }

  private computeDensityAndPressure(): void {
    const { smoothingRadius: h, restDensity, stiffness } = this.config;
    const h2 = h * h;
    const poly6Coeff = 315 / (64 * Math.PI * Math.pow(h, 9));

    for (let i = 0; i < this.particles.length; i++) {
      const pi = this.particles[i];
      let sum = 0;

      for (let j = 0; j < this.particles.length; j++) {
        const pj = this.particles[j];
        const dx = pi.x - pj.x;
        const dy = pi.y - pj.y;
        const r2 = dx * dx + dy * dy;

        if (r2 < h2) {
          const diff = h2 - r2;
          sum += poly6Coeff * diff * diff * diff;
        }
      }

      pi.density = Math.max(sum * 420, restDensity * 0.35);
      const ratio = pi.density / restDensity;
      pi.pressure = ratio > 1 ? stiffness * (Math.pow(ratio, 3) - 1) : 0;
    }
  }

  private computeForces(): void {
    const { smoothingRadius: h, viscosity, cohesionStrength, gravity } = this.config;
    const spikyGradCoeff = -45 / (Math.PI * Math.pow(h, 6));
    const viscLapCoeff = 45 / (Math.PI * Math.pow(h, 6));
    const interactionRadius = h * 1.35;

    for (let i = 0; i < this.particles.length; i++) {
      const pi = this.particles[i];
      let fx = this.tiltForce.x;
      let fy = pi.density * gravity + this.tiltForce.y;

      for (let j = 0; j < this.particles.length; j++) {
        if (i === j) continue;
        const pj = this.particles[j];
        const dx = pi.x - pj.x;
        const dy = pi.y - pj.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.0001 && dist < interactionRadius) {
          const nx = dx / dist;
          const ny = dy / dist;

          if (dist < h) {
            const hMinusR = h - dist;
            const avgPressure = (pi.pressure + pj.pressure) * 0.5;
            const pressureMag =
              spikyGradCoeff * hMinusR * hMinusR * (avgPressure / Math.max(pj.density, 0.1));
            fx -= nx * pressureMag * 0.06;
            fy -= ny * pressureMag * 0.06;

            const viscMag = viscLapCoeff * (h - dist) * viscosity * 0.08;
            fx += (pj.vx - pi.vx) * viscMag;
            fy += (pj.vy - pi.vy) * viscMag;
          }

          const normalizedDist = dist / interactionRadius;
          if (normalizedDist > 0.25 && normalizedDist < 1.0) {
            const pull =
              Math.sin(normalizedDist * Math.PI) *
              cohesionStrength *
              (pj.density / this.config.restDensity) *
              0.045;
            fx -= nx * pull;
            fy -= ny * pull;
          }
        }
      }

      if (this.pointer.active) {
        const pdx = this.pointer.x - pi.x;
        const pdy = this.pointer.y - pi.y;
        const pDist = Math.hypot(pdx, pdy);
        const influenceRadius = h * 4.5;

        if (pDist > 0.001 && pDist < influenceRadius) {
          const falloff = 1 - pDist / influenceRadius;
          const sign = this.pointer.attract ? 1 : -1.4;
          fx += (pdx / pDist) * falloff * 950 * sign + this.pointer.vx * falloff * 1.4;
          fy += (pdy / pDist) * falloff * 950 * sign + this.pointer.vy * falloff * 1.4;
        }
      }

      pi.fx = fx;
      pi.fy = fy;
    }
  }

  private integrate(dt: number): void {
    const { width, height } = this.getLogicalSize();
    const { damping, boundaryRestitution } = this.config;
    const margin = 10;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const invMass = 1 / Math.max(p.density, 0.25);

      p.vx = (p.vx + p.fx * invMass * dt) * damping;
      p.vy = (p.vy + p.fy * invMass * dt) * damping;

      const speed = Math.hypot(p.vx, p.vy);
      const maxSpeed = 1400;
      if (speed > maxSpeed) {
        p.vx = (p.vx / speed) * maxSpeed;
        p.vy = (p.vy / speed) * maxSpeed;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < margin) {
        p.x = margin;
        p.vx = Math.abs(p.vx) * boundaryRestitution;
      } else if (p.x > width - margin) {
        p.x = width - margin;
        p.vx = -Math.abs(p.vx) * boundaryRestitution;
      }

      if (p.y < margin) {
        p.y = margin;
        p.vy = Math.abs(p.vy) * boundaryRestitution;
      } else if (p.y > height - margin) {
        p.y = height - margin;
        p.vy = -Math.abs(p.vy) * boundaryRestitution;
      }
    }
  }

  private render(): void {
    const { width, height } = this.getLogicalSize();
    const scaleX = this.offscreen.width / width;
    const scaleY = this.offscreen.height / height;

    const bgGrad = this.ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, "#0b0f17");
    bgGrad.addColorStop(0.5, "#131a26");
    bgGrad.addColorStop(1, "#090d14");
    this.ctx.fillStyle = bgGrad;
    this.ctx.fillRect(0, 0, width, height);

    this.offCtx.clearRect(0, 0, this.offscreen.width, this.offscreen.height);
    this.offCtx.save();
    this.offCtx.scale(scaleX, scaleY);
    this.offCtx.globalCompositeOperation = "lighter";

    const splatRadius = this.config.smoothingRadius * 1.15;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const grad = this.offCtx.createRadialGradient(p.x, p.y, 1, p.x, p.y, splatRadius);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
      grad.addColorStop(0.55, "rgba(200, 215, 235, 0.11)");
      grad.addColorStop(1, "rgba(200, 215, 235, 0)");

      this.offCtx.fillStyle = grad;
      this.offCtx.beginPath();
      this.offCtx.arc(p.x, p.y, splatRadius, 0, Math.PI * 2);
      this.offCtx.fill();
    }
    this.offCtx.restore();

    this.ctx.save();
    this.ctx.globalCompositeOperation = "screen";
    this.ctx.drawImage(this.offscreen, 0, 0, width, height);
    this.ctx.restore();

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const speedRatio = Math.min(1, Math.hypot(p.vx, p.vy) / 600);
      const coreRadius = this.config.smoothingRadius * 0.44;

      const metalGrad = this.ctx.createRadialGradient(
        p.x - coreRadius * 0.35,
        p.y - coreRadius * 0.35,
        coreRadius * 0.05,
        p.x,
        p.y,
        coreRadius
      );
      metalGrad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
      metalGrad.addColorStop(0.32, "rgba(212, 224, 238, 0.42)");
      metalGrad.addColorStop(0.75, "rgba(92, 108, 132, 0.22)");
      metalGrad.addColorStop(1, "rgba(40, 48, 64, 0)");

      this.ctx.fillStyle = metalGrad;
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, coreRadius, 0, Math.PI * 2);
      this.ctx.fill();

      const specX = p.x - coreRadius * (0.38 + speedRatio * 0.12);
      const specY = p.y - coreRadius * (0.42 + speedRatio * 0.08);
      this.ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + speedRatio * 0.35})`;
      this.ctx.beginPath();
      this.ctx.arc(specX, specY, coreRadius * 0.18, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }
}

