export interface Vec2 {
    x: number;
    y: number;
  }
  
  export interface LiquidMetalConfig {
    particleCount: number;
    smoothingRadius: number;
    restDensity: number;
    stiffness: number;
    viscosity: number;
    cohesionStrength: number;
    gravity: number;
    timeStep: number;
    substeps: number;
    damping: number;
    boundaryRestitution: number;
  }
  
  export interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    fx: number;
    fy: number;
    density: number;
    pressure: number;
  }
  
  export const DEFAULT_METAL_CONFIG: LiquidMetalConfig = {
    particleCount: 420,
    smoothingRadius: 26,
    restDensity: 1.0,
    stiffness: 420,
    viscosity: 0.14,
    cohesionStrength: 185,
    gravity: 480,
    timeStep: 1 / 60,
    substeps: 3,
    damping: 0.998,
    boundaryRestitution: 0.35,
  };
  