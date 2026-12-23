/**
 * ZK AUTOHUB — GLOBAL ANIMATIONS & VISUAL EFFECTS
 * Canvas Particle System • Ambient Atmosphere • Scroll Reveals • Telemetry Oscilloscope
 */

(function () {
  'use strict';

  // Check prefers-reduced-motion
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ==========================================================================
     1. FLOATING RED ORBS PARTICLE CANVAS
     ========================================================================== */
  const canvas = document.getElementById('ambient-canvas');
  if (canvas && !prefersReducedMotion) {
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Particle settings
    const particleCount = Math.min(width > 768 ? 45 : 22, 60);
    const particles = [];

    class RedOrb {
      constructor() {
        this.reset(true);
      }

      reset(initial = false) {
        this.x = Math.random() * width;
        this.y = initial ? Math.random() * height : height + 10;
        this.radius = 1.5 + Math.random() * 3.5;
        this.vx = (Math.random() - 0.5) * 0.45;
        this.vy = -0.2 - Math.random() * 0.55;
        this.alpha = 0.15 + Math.random() * 0.45;
        this.pulse = Math.random() * Math.PI * 2;
        this.pulseSpeed = 0.015 + Math.random() * 0.025;
      }

      update() {
        this.x += this.vx;
        this.y += this.vy;
        this.pulse += this.pulseSpeed;

        // Wrap or reset at edges
        if (this.y < -15 || this.x < -15 || this.x > width + 15) {
          this.reset(false);
        }
      }

      draw() {
        const currentAlpha = Math.max(0.08, this.alpha + Math.sin(this.pulse) * 0.12);
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.shadowBlur = this.radius * 3.5;
        ctx.shadowColor = '#E53935';
        ctx.fillStyle = `rgba(229, 57, 53, ${currentAlpha})`;
        ctx.fill();
        ctx.restore();
      }
    }

    // Initialize particles
    for (let i = 0; i < particleCount; i++) {
      particles.push(new RedOrb());
    }

    // Animation Loop
    let animationId = null;
    function renderParticles() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        particles[i].update();
        particles[i].draw();
      }
      animationId = requestAnimationFrame(renderParticles);
    }

    // Handle Window Resize
    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    // Pause when tab is inactive to preserve resources
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(animationId);
      } else {
        renderParticles();
      }
    });

    renderParticles();
  }

  /* ==========================================================================
     2. SCROLL REVEALS (IntersectionObserver)
     ========================================================================== */
  const revealElements = document.querySelectorAll('.reveal-on-scroll');
  if ('IntersectionObserver' in window && revealElements.length > 0) {
    const observerOptions = {
      threshold: 0.12,
      rootMargin: '0px 0px -40px 0px'
    };

    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, observerOptions);

    revealElements.forEach(el => revealObserver.observe(el));
  } else {
    // Fallback if IntersectionObserver is unsupported
    revealElements.forEach(el => el.classList.add('is-revealed'));
  }

  /* ==========================================================================
     3. DIAGNOSTICS OSCILLOSCOPE WAVEFORM ANIMATION
     ========================================================================== */
  const scopeCanvas = document.getElementById('scope-canvas');
  if (scopeCanvas && !prefersReducedMotion) {
    const sCtx = scopeCanvas.getContext('2d');
    let sWidth = (scopeCanvas.width = scopeCanvas.offsetWidth || 700);
    let sHeight = (scopeCanvas.height = scopeCanvas.offsetHeight || 140);

    let offset = 0;

    function drawGrid() {
      sCtx.strokeStyle = 'rgba(41, 43, 48, 0.4)';
      sCtx.lineWidth = 1;
      const step = 20;

      for (let x = 0; x < sWidth; x += step) {
        sCtx.beginPath();
        sCtx.moveTo(x, 0);
        sCtx.lineTo(x, sHeight);
        sCtx.stroke();
      }

      for (let y = 0; y < sHeight; y += step) {
        sCtx.beginPath();
        sCtx.moveTo(0, y);
        sCtx.lineTo(sWidth, y);
        sCtx.stroke();
      }

      // Center line in red
      sCtx.strokeStyle = 'rgba(229, 57, 53, 0.2)';
      sCtx.beginPath();
      sCtx.moveTo(0, sHeight / 2);
      sCtx.lineTo(sWidth, sHeight / 2);
      sCtx.stroke();
    }

    function drawWave() {
      sCtx.clearRect(0, 0, sWidth, sHeight);
      drawGrid();

      sCtx.save();
      sCtx.beginPath();
      sCtx.strokeStyle = '#E53935';
      sCtx.lineWidth = 2;
      sCtx.shadowBlur = 8;
      sCtx.shadowColor = '#E53935';

      const midY = sHeight / 2;
      for (let x = 0; x < sWidth; x++) {
        // Compound wave simulating CAN-bus telemetry signal pulses
        const wave1 = Math.sin((x + offset) * 0.04) * 26;
        const wave2 = Math.sin((x + offset) * 0.09) * 12;
        const wave3 = Math.cos((x - offset * 0.5) * 0.02) * 8;
        const y = midY + wave1 + wave2 + wave3;

        if (x === 0) sCtx.moveTo(x, y);
        else sCtx.lineTo(x, y);
      }
      sCtx.stroke();
      sCtx.restore();

      offset += 1.8;
      requestAnimationFrame(drawWave);
    }

    window.addEventListener('resize', () => {
      if (scopeCanvas.offsetWidth) {
        sWidth = scopeCanvas.width = scopeCanvas.offsetWidth;
        sHeight = scopeCanvas.height = scopeCanvas.offsetHeight;
      }
    });

    drawWave();
  }

  /* ==========================================================================
     4. BUTTON HOVER RIPPLE / GLOW EFFECT
     ========================================================================== */
  document.querySelectorAll('.btn-primary').forEach(button => {
    button.addEventListener('mousemove', e => {
      const rect = button.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      button.style.setProperty('--mouse-x', `${x}px`);
      button.style.setProperty('--mouse-y', `${y}px`);
    });
  });

  /* ==========================================================================
     5. UNIVERSAL THEME SWITCHER (LIGHT / DARK MODE)
     Default: Light Mode (White & Red) for first-time visitors
     ========================================================================== */
  function initThemeSwitcher() {
    const saved = localStorage.getItem('zk_autohub_theme');
    const currentTheme = (saved === 'dark') ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', currentTheme);

    const toggleButtons = document.querySelectorAll('.theme-toggle-btn');
    toggleButtons.forEach(btn => {
      btn.setAttribute('title', currentTheme === 'dark' ? 'Switch to Light Mode (Sun)' : 'Switch to Dark Mode (Moon)');
      
      // Clean previous listener if re-run
      btn.onclick = (e) => {
        e.preventDefault();
        const activeTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        const nextTheme = (activeTheme === 'dark') ? 'light' : 'dark';

        document.documentElement.setAttribute('data-theme', nextTheme);
        localStorage.setItem('zk_autohub_theme', nextTheme);

        toggleButtons.forEach(b => {
          b.setAttribute('title', nextTheme === 'dark' ? 'Switch to Light Mode (Sun)' : 'Switch to Dark Mode (Moon)');
        });

        // Broadcast to 3D vehicle canvas and other dynamic modules
        window.dispatchEvent(new CustomEvent('themeChanged', { detail: { theme: nextTheme } }));
      };
    });
  }

  // Run immediately and also on DOMContentLoaded
  initThemeSwitcher();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThemeSwitcher);
  }

  // Cross-tab synchronization
  window.addEventListener('storage', (e) => {
    if (e.key === 'zk_autohub_theme') {
      const newTheme = (e.newValue === 'dark') ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', newTheme);
      window.dispatchEvent(new CustomEvent('themeChanged', { detail: { theme: newTheme } }));
    }
  });

  /* ==========================================================================
     6. PAGE PRELOADER CONTROLLER (RED TYRE ANIMATION)
     ========================================================================== */
  function dismissPagePreloader() {
    const preloader = document.getElementById('page-preloader');
    if (preloader && !preloader.classList.contains('fade-out')) {
      preloader.classList.add('fade-out');
    }
  }

  if (document.readyState === 'complete') {
    setTimeout(dismissPagePreloader, 400);
  } else {
    window.addEventListener('load', () => {
      setTimeout(dismissPagePreloader, 400);
    });
    // Safety fallback: dismiss after 1.2s regardless of network delay
    setTimeout(dismissPagePreloader, 1200);
  }
})();
