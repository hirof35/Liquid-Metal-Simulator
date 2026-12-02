import "./style.css";
import { LiquidMetalSimulator } from "./simulator";

const canvas = document.querySelector<HTMLCanvasElement>("#metal-canvas");
if (!canvas) {
  throw new Error("#metal-canvas element not found.");
}

const simulator = new LiquidMetalSimulator(canvas);
simulator.start();

// UIスライダーとの連携
const cohesionInput = document.querySelector<HTMLInputElement>("#cohesion");
const viscosityInput = document.querySelector<HTMLInputElement>("#viscosity");
const gravityInput = document.querySelector<HTMLInputElement>("#gravity");
const resetBtn = document.querySelector<HTMLButtonElement>("#reset-btn");

cohesionInput?.addEventListener("input", (e) => {
  const value = Number((e.target as HTMLInputElement).value);
  simulator.updateConfig({ cohesionStrength: value });
});

viscosityInput?.addEventListener("input", (e) => {
  const value = Number((e.target as HTMLInputElement).value);
  simulator.updateConfig({ viscosity: value });
});

gravityInput?.addEventListener("input", (e) => {
  const value = Number((e.target as HTMLInputElement).value);
  simulator.updateConfig({ gravity: value });
});

resetBtn?.addEventListener("click", () => {
  simulator.resetParticles();
});
