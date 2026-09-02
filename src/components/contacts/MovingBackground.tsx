import { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  alpha: number;
  color: string;
  pulseSpeed: number;
  pulseOffset: number;
}

export function MovingBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef<{ x: number | null; y: number | null; radius: number }>({
    x: null,
    y: null,
    radius: 140,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let isVisible = true;

    // Cyber neon palette
    const colors = [
      "rgba(52, 211, 153, ", // emerald-400
      "rgba(34, 211, 238, ", // cyan-400
      "rgba(192, 132, 252, ", // purple-400
      "rgba(45, 212, 191, ", // teal-400
    ];

    const initParticles = (count: number) => {
      particles = [];
      for (let i = 0; i < count; i++) {
        const color = colors[Math.floor(Math.random() * colors.length)];
        const radius = Math.random() * 2 + 1;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.45,
          radius,
          baseAlpha: Math.random() * 0.4 + 0.2,
          alpha: Math.random() * 0.4 + 0.2,
          color,
          pulseSpeed: Math.random() * 0.02 + 0.01,
          pulseOffset: Math.random() * Math.PI * 2,
        });
      }
    };

    const handleResize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.scale(dpr, dpr);

      // Adjust particle count based on screen size for optimal performance
      const particleDensity = width < 768 ? 32 : 65;
      initParticles(particleDensity);
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    // Mouse movement listeners
    const handleMouseMove = (e: MouseEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };

    const handleMouseLeave = () => {
      mouseRef.current.x = null;
      mouseRef.current.y = null;
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("mouseleave", handleMouseLeave);

    // Visibility listener to save battery/resources when background tab
    const handleVisibilityChange = () => {
      isVisible = document.visibilityState === "visible";
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let frameCount = 0;
    const connectionDistance = width < 768 ? 95 : 130;

    const render = () => {
      if (!isVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      ctx.clearRect(0, 0, width, height);
      frameCount++;

      const mouse = mouseRef.current;

      // Update and draw particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Move
        p.x += p.vx;
        p.y += p.vy;

        // Bounce on edges
        if (p.x < 0) {
          p.x = 0;
          p.vx *= -1;
        } else if (p.x > width) {
          p.x = width;
          p.vx *= -1;
        }

        if (p.y < 0) {
          p.y = 0;
          p.vy *= -1;
        } else if (p.y > height) {
          p.y = height;
          p.vy *= -1;
        }

        // Mouse interaction (gentle repulsion)
        if (mouse.x !== null && mouse.y !== null) {
          const dx = mouse.x - p.x;
          const dy = mouse.y - p.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouse.radius) {
            const force = (mouse.radius - dist) / mouse.radius;
            p.x -= (dx / dist) * force * 1.8;
            p.y -= (dy / dist) * force * 1.8;
          }
        }

        // Pulsing glow
        const pulse = Math.sin(frameCount * p.pulseSpeed + p.pulseOffset);
        p.alpha = Math.max(0.1, p.baseAlpha + pulse * 0.15);

        // Draw particle with soft glow
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${p.color}${p.alpha})`;
        ctx.fill();

        // Draw connection lines to nearby particles
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < connectionDistance) {
            const lineAlpha = (1 - dist / connectionDistance) * 0.15;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(52, 211, 153, ${lineAlpha})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseleave", handleMouseLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none">
      {/* Deep Obsidian Gradient Base */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-[#030712] opacity-95" />

      {/* Animated Flowing Cyber Grid */}
      <div className="absolute inset-0 cyber-grid-animated animate-grid-scroll opacity-40 [mask-image:radial-gradient(ellipse_at_center,transparent_0%,black_100%),linear-gradient(to_bottom,black_60%,transparent_100%)]" />

      {/* High-Tech Perspective Horizon Grid Line (Subtle bottom glow) */}
      <div className="absolute -bottom-20 left-0 right-0 h-72 bg-gradient-to-t from-emerald-500/10 via-cyan-500/5 to-transparent blur-3xl opacity-70" />

      {/* Floating Holographic Plasma Orbs with Non-linear CSS Keyframes */}
      <div
        className="absolute -top-24 left-[10%] w-[550px] h-[550px] rounded-full bg-emerald-500/15 blur-[130px] animate-plasma-1 mix-blend-screen"
        style={{ animationDuration: "16s" }}
      />
      <div
        className="absolute top-[28%] right-[8%] w-[500px] h-[500px] rounded-full bg-cyan-500/15 blur-[140px] animate-plasma-2 mix-blend-screen"
        style={{ animationDuration: "20s" }}
      />
      <div
        className="absolute bottom-[10%] left-[25%] w-[600px] h-[500px] rounded-full bg-purple-600/12 blur-[150px] animate-plasma-3 mix-blend-screen"
        style={{ animationDuration: "24s" }}
      />
      <div
        className="absolute top-[50%] left-[45%] w-[400px] h-[400px] rounded-full bg-teal-400/10 blur-[120px] animate-plasma-1 mix-blend-screen"
        style={{ animationDuration: "18s", animationDelay: "-6s" }}
      />

      {/* Laser Sweep Scanline (Futuristic scanning effect) */}
      <div className="absolute inset-x-0 h-40 bg-gradient-to-b from-transparent via-emerald-400/[0.03] to-transparent animate-laser-sweep" />

      {/* Interactive Constellation & Neural Network HTML5 Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full"
      />

      {/* Vignette Edge Shading for Maximum Content Contrast */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(2,6,23,0.65)_100%)]" />
    </div>
  );
}
