"use client";

import { useEffect, useRef } from "react";
import type { CoreState } from "@/lib/types";

interface UltronCoreProps {
  state: CoreState;
  audioLevelRef: React.MutableRefObject<number>;
  frequencyBinsRef: React.MutableRefObject<Uint8Array | null>;
  onClick?: () => void;
  ariaLabel?: string;
}

interface EmberParticle {
  angle: number;
  radiusRatio: number;
  speed: number;
  size: number;
  alpha: number;
  phase: number;
}

export function UltronCore({
  state,
  audioLevelRef,
  frequencyBinsRef,
  onClick,
  ariaLabel = "Ultron Core — click to talk or stop speaking",
}: UltronCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<CoreState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const embers: EmberParticle[] = Array.from({ length: 34 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 34 + Math.random() * 0.25,
      radiusRatio: 0.56 + Math.random() * 0.36,
      speed: (Math.random() * 0.35 + 0.12) * (i % 2 === 0 ? 1 : -1),
      size: 1.1 + Math.random() * 2.1,
      alpha: 0.22 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let time = 0;
    let smoothLevel = 0;
    let smoothIntensity = 0.22;
    let smoothSpeed = 1;
    let lastTs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      time += dt;

      const s = stateRef.current;
      const targetLevel = Math.min(Math.max(audioLevelRef.current, 0), 1);
      smoothLevel += (targetLevel - smoothLevel) * Math.min(1, dt * 16);

      const targetIntensity =
        s === "speaking"
          ? 0.85 + smoothLevel * 0.5
          : s === "thinking"
            ? 0.72
            : s === "listening"
              ? 0.58 + smoothLevel * 0.45
              : s === "error"
                ? 0.48
                : 0.24;

      const targetSpeed =
        s === "thinking"
          ? 3.1
          : s === "speaking"
            ? 1.9 + smoothLevel * 1.4
            : s === "listening"
              ? 1.35 + smoothLevel * 0.8
              : 0.7;

      smoothIntensity += (targetIntensity - smoothIntensity) * Math.min(1, dt * 6);
      smoothSpeed += (targetSpeed - smoothSpeed) * Math.min(1, dt * 5);

      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const base = Math.min(width, height) * 0.5;

      ctx.clearRect(0, 0, width, height);

      // Subtle breathing motion layered with live audio pulse
      const breath = Math.sin(time * (s === "thinking" ? 4.5 : 1.75)) * 0.032;
      const pulseBoost =
        s === "speaking"
          ? smoothLevel * 0.145
          : s === "listening"
            ? smoothLevel * 0.095
            : 0;

      // Primary hue shift for error state (warm amber-crimson)
      const coreRgb = s === "error" ? "255, 138, 44" : "255, 36, 52";
      const hotRgb = s === "error" ? "255, 210, 140" : "255, 152, 138";
      const deepRgb = s === "error" ? "130, 38, 12" : "138, 10, 22";

      // 1. Deep volumetric outer aura
      const auraRadius = base * (0.98 + pulseBoost * 0.65);
      const aura = ctx.createRadialGradient(cx, cy, base * 0.12, cx, cy, auraRadius);
      aura.addColorStop(0, `rgba(${coreRgb}, ${0.26 + smoothIntensity * 0.18})`);
      aura.addColorStop(0.45, `rgba(${deepRgb}, ${0.14 + smoothIntensity * 0.1})`);
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Orbiting outer precision arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.22 * smoothSpeed);
      ctx.lineWidth = Math.max(1.2, base * 0.008);
      ctx.strokeStyle = `rgba(${coreRgb}, ${0.2 + smoothIntensity * 0.25})`;
      const outerArcR = base * 0.86;
      for (let i = 0; i < 3; i++) {
        const start = i * ((Math.PI * 2) / 3) + 0.18;
        ctx.beginPath();
        ctx.arc(0, 0, outerArcR, start, start + 1.38);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Subtle tick reticle ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-time * 0.14 * smoothSpeed);
      const tickInner = base * 0.76;
      const tickOuter = base * 0.8;
      ctx.lineWidth = Math.max(1, base * 0.006);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const major = i % 6 === 0;
        const r0 = major ? tickInner - base * 0.025 : tickInner;
        const r1 = major ? tickOuter + base * 0.014 : tickOuter;
        ctx.strokeStyle = `rgba(${major ? hotRgb : coreRgb}, ${
          major ? 0.42 + smoothIntensity * 0.25 : 0.14 + smoothIntensity * 0.1
        })`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Audio-reactive harmonic wave halo
      const wavePoints = 96;
      const bins = frequencyBinsRef.current;
      const waveBaseR = base * (0.58 + breath * 0.5 + pulseBoost * 0.45);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      for (let i = 0; i <= wavePoints; i++) {
        const idx = i % wavePoints;
        const theta = (idx / wavePoints) * Math.PI * 2;
        let binEnergy = 0;
        if (bins && bins.length > 0 && (s === "speaking" || s === "listening")) {
          // Mirror spectrum symmetrically for cohesive reactor look
          const half = Math.floor(bins.length * 0.5);
          const mirrorIdx =
            idx < wavePoints / 2
              ? Math.floor((idx / (wavePoints / 2)) * half)
              : Math.floor(((wavePoints - idx) / (wavePoints / 2)) * half);
          binEnergy = (bins[Math.min(mirrorIdx, bins.length - 1)] || 0) / 255;
        } else {
          const synthA = Math.sin(theta * 5 + time * 3.1 * smoothSpeed);
          const synthB = Math.cos(theta * 9 - time * 2.4 * smoothSpeed);
          binEnergy =
            (s === "speaking"
              ? 0.22 + smoothLevel * 0.68
              : s === "thinking"
                ? 0.22
                : s === "listening"
                  ? 0.14 + smoothLevel * 0.42
                  : 0.05) *
            (0.55 + 0.45 * synthA * synthB);
        }

        const amp =
          s === "speaking"
            ? base * 0.16 * binEnergy
            : s === "listening"
              ? base * 0.11 * binEnergy
              : s === "thinking"
                ? base * 0.06 * binEnergy
                : base * 0.025 * binEnergy;

        const r = waveBaseR + amp;
        const x = Math.cos(theta) * r;
        const y = Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${coreRgb}, ${0.38 + smoothIntensity * 0.48})`;
      ctx.lineWidth = Math.max(1.6, base * 0.012);
      ctx.shadowColor = `rgba(${coreRgb}, 0.78)`;
      ctx.shadowBlur = base * (0.06 + smoothIntensity * 0.08);
      ctx.stroke();
      ctx.restore();

      // 5. Counter-rotating segmented containment rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-time * 0.62 * smoothSpeed);
      ctx.strokeStyle = `rgba(${hotRgb}, ${0.28 + smoothIntensity * 0.35})`;
      ctx.lineWidth = Math.max(1.5, base * 0.011);
      const midR = base * (0.5 + breath * 0.35 + pulseBoost * 0.25);
      for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI / 2) + 0.14;
        ctx.beginPath();
        ctx.arc(0, 0, midR, a0, a0 + 0.88);
        ctx.stroke();
      }
      ctx.restore();

      // 6. Expanding echo pulse rings while speaking or listening
      if (s === "speaking" || s === "listening") {
        const echoCount = 2;
        for (let i = 0; i < echoCount; i++) {
          const cycle = (time * (s === "speaking" ? 1.15 : 0.72) + i / echoCount) % 1;
          const r = base * (0.42 + cycle * 0.52);
          const alpha = (1 - cycle) * (0.14 + smoothLevel * 0.34);
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${coreRgb}, ${alpha})`;
          ctx.lineWidth = Math.max(1, base * 0.009 * (1 - cycle * 0.5));
          ctx.stroke();
        }
      }

      // 7. Inner dark housing sphere + glowing molten plasma nucleus
      const shellR = base * (0.41 + breath * 0.4 + pulseBoost * 0.45);
      const shellGrad = ctx.createRadialGradient(
        cx - shellR * 0.2,
        cy - shellR * 0.2,
        shellR * 0.05,
        cx,
        cy,
        shellR
      );
      shellGrad.addColorStop(0, `rgba(${hotRgb}, ${0.95})`);
      shellGrad.addColorStop(0.28, `rgba(${coreRgb}, 0.96)`);
      shellGrad.addColorStop(0.68, `rgba(${deepRgb}, 0.94)`);
      shellGrad.addColorStop(1, "rgba(18, 3, 5, 0.95)");

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, shellR, 0, Math.PI * 2);
      ctx.fillStyle = shellGrad;
      ctx.shadowColor = `rgba(${coreRgb}, ${0.62 + smoothIntensity * 0.32})`;
      ctx.shadowBlur = base * (0.22 + pulseBoost * 0.55);
      ctx.fill();
      ctx.restore();

      // 8. Inner swirling plasma filaments
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.arc(0, 0, shellR * 0.94, 0, Math.PI * 2);
      ctx.clip();

      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.rotate(time * (0.75 + k * 0.38) * smoothSpeed * (k % 2 === 0 ? 1 : -1));
        ctx.beginPath();
        const rx = shellR * (0.72 - k * 0.12);
        const ry = shellR * (0.32 + k * 0.08);
        ctx.ellipse(0, 0, rx, ry, k * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${hotRgb}, ${0.22 + smoothIntensity * 0.28})`;
        ctx.lineWidth = Math.max(1.2, base * 0.014);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 9. Incandescent pinpoint iris
      const irisR =
        shellR * (0.34 + breath * 0.5 + (s === "speaking" ? smoothLevel * 0.28 : smoothLevel * 0.14));
      const irisGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, irisR);
      irisGrad.addColorStop(0, "rgba(255, 245, 240, 0.96)");
      irisGrad.addColorStop(0.32, `rgba(${hotRgb}, 0.88)`);
      irisGrad.addColorStop(0.75, `rgba(${coreRgb}, 0.38)`);
      irisGrad.addColorStop(1, "rgba(255, 30, 45, 0)");
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
      ctx.fill();

      // 10. Orbiting ember particles
      for (const p of embers) {
        p.angle += p.speed * dt * (0.65 + smoothSpeed * 0.45);
        const wobble = Math.sin(time * 2.1 + p.phase) * 0.035;
        const r = base * (p.radiusRatio + wobble + pulseBoost * 0.22);
        const px = cx + Math.cos(p.angle) * r;
        const py = cy + Math.sin(p.angle) * r;
        const glowAlpha = p.alpha * (0.5 + smoothIntensity * 0.6);

        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.8, p.size * (base / 180)), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${hotRgb}, ${Math.min(1, glowAlpha)})`;
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [audioLevelRef, frequencyBinsRef]);

  return (
    <button
      type="button"
      id="ultron-core-trigger"
      className="core-wrapper"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <canvas ref={canvasRef} className="core-canvas" />
    </button>
  );
}
