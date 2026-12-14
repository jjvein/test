/* ASTRA 星穹粒子场 —— Canvas 2D 穹顶星系（用户提供的画廊版本，逻辑原样保留）
   预渲染星尘/光球/辉光/焦点星芒精灵 + 球面穹顶投影 + 弹簧阻尼鼠标扰动 + 入场揭示。 */
(() => {
      const stage = document.getElementById("stage");
      const sky = document.getElementById("sky");
      const bloomCanvas = document.getElementById("bloomCanvas");
      const mainCanvas = document.getElementById("mainCanvas");
      const titleOverlay = document.getElementById("titleOverlay");
      const hintBadge = document.getElementById("hintBadge");
      const speedInput = document.getElementById("speedInput");
      const forceInput = document.getElementById("forceInput");
      const toggleTitle = document.getElementById("toggleTitle");
      const replayBtn = document.getElementById("replayBtn");

      const bloomCtx = bloomCanvas.getContext("2d", { willReadFrequently: true });
      const mainCtx = mainCanvas.getContext("2d");
      if (!bloomCtx || !mainCtx) {
        const fb = document.getElementById("astra-fallback");
        if (fb) { fb.hidden = false; fb.style.display = "flex"; }
        const st = document.getElementById("stage");
        if (st) st.style.display = "none";
        return;
      }

      let speedMult = parseFloat(speedInput.value);
      let forceMult = parseFloat(forceInput.value);

      speedInput.addEventListener("input", () => {
        speedMult = parseFloat(speedInput.value);
      });
      forceInput.addEventListener("input", () => {
        forceMult = parseFloat(forceInput.value);
      });
      toggleTitle.addEventListener("change", () => {
        titleOverlay.style.opacity = toggleTitle.checked ? "1" : "0";
      });

      // Deterministic PRNG (LCG matching the original sky generator)
      function createRng(seed) {
        let s = seed >>> 0;
        return () => ((s = (Math.imul(s, 1664525) + 0x3c6ef35f) >>> 0) / 0x100000000);
      }

      function smoothstep(x) {
        const t = Math.max(0, Math.min(1, x));
        return t * t * (3 - 2 * t);
      }

      function makeCanvas(size, drawFn) {
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const g = c.getContext("2d");
        if (g) {
          g.translate(size / 2, size / 2);
          g.scale(size / 2, size / 2);
          drawFn(g);
        }
        return c;
      }

      function radial(g, sx, sy, stops, rot = 0) {
        g.save();
        g.rotate(rot);
        g.scale(sx, sy);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        for (const [offset, color] of stops) grad.addColorStop(offset, color);
        g.fillStyle = grad;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }

      // Pre-rendered particle sprites matching Astra's ice / white / amber palette
      const dustPalettes = {
        ice: { core: "#e6faff", edge: "#4fbaff", halo: "#007bff" },
        white: { core: "#ffffff", edge: "#d5edff", halo: "#89c8ff" },
        amber: { core: "#fffdfb", edge: "#ffe5d4", halo: "#ffb18b" },
      };

      function buildDustSprites(tint) {
        const { core, edge, halo } = dustPalettes[tint];
        const master = makeCanvas(64, (g) => {
          radial(g, 1, 1, [
            [0, "#ffffff"],
            [0.15, core],
            [0.24, edge + "da"],
            [0.35, halo + "73"],
            [0.58, halo + "23"],
            [1, halo + "00"],
          ]);
        });
        return [8, 16, 32, 64].map((sz) =>
          makeCanvas(sz, (g) => {
            g.imageSmoothingQuality = "high";
            g.drawImage(master, -1, -1, 2, 2);
          })
        );
      }

      const orbPalettes = {
        ice: { edge: "#d5eeff", halo: "#70b9ff" },
        pearl: { edge: "#f8f9ff", halo: "#ccdfff" },
        peach: { edge: "#fff1e7", halo: "#ffb989" },
      };

      function buildOrbSprite(tint) {
        const { edge, halo } = orbPalettes[tint];
        return makeCanvas(192, (g) => {
          radial(g, 1, 1, [
            [0, "#ffffff"],
            [0.038, "#ffffff"],
            [0.063, edge],
            [0.086, halo + "c2"],
            [0.12, halo + "6c"],
            [0.18, edge + "33"],
            [0.29, edge + "14"],
            [0.5, edge + "06"],
            [1, edge + "00"],
          ]);
        });
      }

      function buildBloomSprite(hex) {
        return makeCanvas(96, (g) => {
          radial(g, 1, 1, [
            [0, hex],
            [0.15, hex + "e3"],
            [0.3, hex + "a3"],
            [0.5, hex + "49"],
            [0.7, hex + "15"],
            [1, hex + "00"],
          ]);
        });
      }

      function drawSpike(g, angle, len, alpha) {
        g.save();
        g.rotate(angle);
        g.beginPath();
        g.rect(0, -1, 1, 2);
        g.clip();
        g.globalAlpha = alpha;
        radial(g, len, 0.047, [
          [0, "#e5f6ff"],
          [0.16, "#8acbff99"],
          [0.39, "#389ee94a"],
          [0.68, "#157cce14"],
          [1, "#0961aa00"],
        ]);
        radial(g, 0.62 * len, 0.018, [
          [0, "#ffffff"],
          [0.15, "#e9f7fff5"],
          [0.36, "#aad9ff91"],
          [0.65, "#60b4ff28"],
          [1, "#358eff00"],
        ]);
        radial(g, 0.39 * len, 0.008, [
          [0, "#ffffff"],
          [0.22, "#fffffff2"],
          [0.46, "#edf7ffa3"],
          [0.72, "#abd9ff36"],
          [1, "#84caff00"],
        ]);
        g.restore();
      }

      function buildFocusSprite() {
        return makeCanvas(640, (g) => {
          const rng = createRng(616);
          g.globalCompositeOperation = "screen";
          radial(g, 1, 0.86, [
            [0, "#ffffff"],
            [0.04, "#e0efff"],
            [0.08, "#98c7f2"],
            [0.14, "#508dc9"],
            [0.22, "#1b639bd6"],
            [0.32, "#06467979"],
            [0.5, "#003c702b"],
            [1, "#00336400"],
          ]);
          const rayStops = [
            [0, "#c5e7ff33"],
            [0.17, "#8eceff98"],
            [0.36, "#68bbff68"],
            [0.64, "#359fff1e"],
            [1, "#309eff00"],
          ];
          for (let i = 0; i < 48; i++) {
            const r = i < 16 ? (rng() - 0.5) * 0.35 : rng() * Math.PI;
            const len = (0.36 + 0.48 * rng()) * (1 - 0.42 * Math.abs(Math.sin(r)));
            const shift = (rng() - 0.5) * len * 0.18;
            g.save();
            g.rotate(r);
            g.translate(shift, 0);
            for (let k = 0; k < 3; k++) {
              g.globalAlpha = 0.02 + 0.09 * rng() ** 2;
              radial(g, len * (0.55 + 0.45 * rng()), 0.0015 + 0.012 * rng() ** 2, rayStops, (rng() - 0.5) * 0.038);
            }
            g.restore();
          }
          drawSpike(g, 0, 0.68, 1);
          drawSpike(g, Math.PI, 0.68, 1);
          drawSpike(g, -Math.PI / 2, 0.6, 1);
          drawSpike(g, Math.PI / 2, 0.6, 1);
          const diagStops = [
            [0, "#ffffff"],
            [0.29, "#e5f5ff9c"],
            [0.65, "#92ceff23"],
            [1, "#68bbff00"],
          ];
          radial(g, 0.16, 0.014, diagStops, 0.79);
          radial(g, 0.19, 0.011, diagStops, -0.93);
          radial(g, 0.069, 0.069, [
            [0, "#fffefa"],
            [0.31, "#fffefa"],
            [0.56, "#f6faffac"],
            [1, "#e4f3ff00"],
          ]);
        });
      }

      const sprites = {
        dust: {
          ice: buildDustSprites("ice"),
          white: buildDustSprites("white"),
          amber: buildDustSprites("amber"),
        },
        orb: {
          ice: buildOrbSprite("ice"),
          white: buildOrbSprite("pearl"),
          amber: buildOrbSprite("peach"),
        },
        bloom: {
          ice: buildBloomSprite("#0074ff"),
          white: buildBloomSprite("#b2d6ff"),
          amber: buildBloomSprite("#ffb889"),
        },
        focus: buildFocusSprite(),
      };

      // Dome geometry constants
      const ASPECT = 1920 / 1080;
      const DOME_R = 1450 / 1080;
      const CENTER_X = 970 / 1920;
      const APEX_Y = 323 / 1080;
      const FOCUS_POS = { x: 0.5, y: (323 - 36) / 1080 };

      const presetOrbs = [
        [65, 440, 4, "ice"], [152, 313, 5, "ice"], [163, 452, 4, "amber"],
        [209, 744, 12, "amber"], [269, 390, 6, "amber"], [340, 681, 9, "ice"],
        [371, 470, 6, "ice"], [499, 378, 9, "amber"], [498, 534, 10, "ice"],
        [554, 473, 9, "amber"], [690, 426, 10, "amber"], [708, 312, 5, "white"],
        [825, 399, 6, "amber"], [927, 471, 6, "white"], [1003, 508, 5, "amber"],
        [1130, 362, 6, "amber"], [1252, 312, 4, "white"], [1370, 512, 10, "amber"],
        [1413, 452, 10, "amber"], [1510, 418, 6, "ice"], [1573, 628, 13, "amber"],
        [1707, 634, 6, "ice"], [1760, 581, 7, "amber"], [1795, 712, 8, "ice"],
        [459, 431, 5, "white"], [674, 553, 5, "white"], [1668, 495, 4, "white"],
      ];

      function projectParticle(p, t) {
        const phase = p.kind === "orb" ? Math.sin(2 * t * Math.PI) : t;
        const arc = p.reach * phase;
        const invR = 1 / DOME_R;
        const lon = (p.longitude + p.drift * arc) * invR;
        const lat = (p.latitude + arc) * invR;
        const cosLat = Math.cos(lat);
        const depth = -Math.sin(lat) * DOME_R;
        return {
          x: CENTER_X + (Math.sin(lon) * cosLat * DOME_R) / ASPECT,
          y: APEX_Y + ((1 - Math.cos(lon) * cosLat) * DOME_R + p.lift),
          depth,
          size: 1 + 0.2 * depth,
        };
      }

      // Generate particles
      const PARTICLE_COUNT = 4200;
      const particles = [];
      (() => {
        const rng = createRng(631);
        const bell = () => rng() + rng() + rng() - 1.5;

        for (const [px, py, rad, tint] of presetOrbs) {
          const dx = (px / 1920 - CENTER_X) * ASPECT;
          const dy = DOME_R + APEX_Y - py / 1080;
          const clampedY = Math.min(dy, Math.sqrt(Math.max(0, DOME_R * DOME_R - dx * dx)));
          const dir = rng() < 0.5 ? -1 : 1;
          const lat = dir * DOME_R * Math.acos(Math.min(1, Math.hypot(dx, clampedY) / DOME_R));
          particles.push({
            kind: "orb",
            tint,
            radius: rad,
            alpha: 1,
            longitude: DOME_R * Math.atan2(dx, clampedY),
            latitude: lat,
            lift: clampedY - dy,
            drift: 0.65 * bell(),
            reach: dir * (0.04 + 0.06 * rng()),
            age: rng(),
            lifetime: 26 + 34 * rng(),
          });
        }

        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const prev = particles[particles.length - 1];
          if (prev && prev.kind === "dust" && prev.radius < 1.7 && rng() < 0.25) {
            particles.push({
              ...prev,
              longitude: prev.longitude + 0.007 * bell(),
              lift: prev.lift + 0.007 * bell(),
              radius: 0.6 + 0.55 * rng(),
            });
            continue;
          }
          const nearApex = rng() < 0.075;
          const trailing = !nearApex && rng() < 0.14;
          const lon = bell() * (nearApex ? 0.73 : 1.33);
          const absLon = Math.abs(lon);
          const centerBias = Math.exp(-((absLon / 0.34) ** 2));
          // Bias downward cascade (mostly positive reach so stars stream down the dome)
          const dir = rng() < 0.84 ? 1 : -1;
          const u = rng();
          const m = rng();
          const crossing = !nearApex && i % 12 === 0;
          particles.push({
            kind: "dust",
            tint: u < 0.025 + 0.18 * centerBias ? "amber" : u < 0.33 + 0.5 * centerBias ? "white" : "ice",
            longitude: lon,
            crossing,
            latitude: dir * (rng() * (nearApex ? 0.045 : 0.26) - 0.45 * (crossing ? 1 : 0)),
            lift: trailing ? -(rng() ** 2) * (0.105 + 0.18 * absLon) : bell() * (nearApex ? 0.012 : 0.048),
            drift: 0.48 * bell(),
            reach: dir * (nearApex ? 0.22 : 0.94 + 0.68 * rng()),
            age: rng(),
            lifetime: 16 + 18 * rng(),
            radius: (0.89 + 0.82 * m ** 3 + 2.7 * m ** 60) * (nearApex ? 1.16 : 1),
            alpha: (0.47 + 0.53 * rng()) * (trailing || crossing ? 0.76 : 1) * (1 - smoothstep((absLon - 0.38) / 0.8)),
          });
        }
      })();

      // Mouse perturbation state (spring-damper + directional wake + radial repulsion)
      const displaced = new Map();
      const pointer = { active: false, x: 0, y: 0, dx: 0, dy: 0 };
      let hasInteracted = false;

      stage.addEventListener("pointerenter", (e) => {
        const rect = stage.getBoundingClientRect();
        pointer.active = true;
        pointer.x = e.clientX - rect.left;
        pointer.y = e.clientY - rect.top;
        pointer.dx = 0;
        pointer.dy = 0;
      });

      stage.addEventListener("pointermove", (e) => {
        const rect = stage.getBoundingClientRect();
        const nx = e.clientX - rect.left;
        const ny = e.clientY - rect.top;
        if (!pointer.active) {
          pointer.active = true;
          pointer.x = nx;
          pointer.y = ny;
          return;
        }
        pointer.dx += nx - pointer.x;
        pointer.dy += ny - pointer.y;
        pointer.x = nx;
        pointer.y = ny;
        if (!hasInteracted) {
          hasInteracted = true;
          hintBadge.style.opacity = "0";
        }
      });

      stage.addEventListener("pointerleave", () => {
        pointer.active = false;
      });

      function updatePerturbation(idx, sx, sy, depthScale, dt, framePtr) {
        const radius = 148;
        let st = displaced.get(idx);
        let dist = Infinity;
        let dx = 0;
        let dy = 0;

        if (framePtr) {
          dx = sx - framePtr.x;
          dy = sy - framePtr.y;
          dist = Math.hypot(dx, dy);
        }

        if (!st && (!framePtr || dist > radius)) return null;
        if (!st) {
          st = { x: 0, y: 0, vx: 0, vy: 0, energy: 0 };
          displaced.set(idx, st);
        }

        if (framePtr && dist < radius) {
          const falloff = (1 - dist / radius);
          const f2 = falloff * falloff * forceMult * depthScale;
          const invD = dist > 0.5 ? 1 / dist : 0;
          // Radial push away + pointer movement wake
          const push = 380 * f2;
          const wake = 16 * f2;
          st.vx += (dx * invD * push + framePtr.dx * wake) * dt;
          st.vy += (dy * invD * push + framePtr.dy * wake) * dt;
          st.energy = Math.min(1, st.energy + falloff * 0.45);
        }

        // Spring back toward home trajectory with viscous damping
        const stiffness = 22;
        const damping = 4.6;
        const ax = -st.x * stiffness - st.vx * damping;
        const ay = -st.y * stiffness - st.vy * damping;
        st.vx += ax * dt;
        st.vy += ay * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.energy *= Math.max(0, 1 - dt * 2.5);

        if (Math.max(Math.abs(st.x), Math.abs(st.y), Math.abs(st.vx), Math.abs(st.vy)) < 0.08 && st.energy < 0.01) {
          displaced.delete(idx);
          return null;
        }
        return st;
      }

      // Reveal & sizing state
      let width = 0;
      let height = 0;
      let dpr = 1;
      let revealProgress = 0;
      let simTime = 0;
      let lastFrameTime = performance.now();
      let revealThresholds = null;

      function resize() {
        const rect = stage.getBoundingClientRect();
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = Math.max(1, Math.round(rect.width));
        height = Math.max(1, Math.round(rect.height));
        mainCanvas.width = Math.round(width * dpr);
        mainCanvas.height = Math.round(height * dpr);
        bloomCanvas.width = Math.max(1, Math.ceil(mainCanvas.width / 8));
        bloomCanvas.height = Math.max(1, Math.ceil(mainCanvas.height / 8));
        revealThresholds = null;
      }

      const ro = new ResizeObserver(resize);
      ro.observe(stage);
      resize();

      replayBtn.addEventListener("click", () => {
        revealProgress = 0;
        revealThresholds = null;
      });

      function drawSprite(ctx, img, x, y, r, alpha) {
        if (r <= 0 || alpha <= 0.004) return;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(img, x - r, y - r, 2 * r, 2 * r);
      }

      function computeThresholds(mapX) {
        const arr = new Float32Array(particles.length);
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const pos = projectParticle(p, p.age);
          const sweep = 0.48 * (mapX(pos.x) / width) - 0.05;
          const arcDist = 0.27 * (1 - Math.exp(-Math.abs(DOME_R - Math.hypot((pos.x - CENTER_X) * ASPECT, DOME_R + APEX_Y - pos.y)) / 0.13));
          const offset = p.kind === "dust" ? 0.04 * p.age : 0.06;
          arr[i] = Math.min(0.76, sweep + arcDist + offset - 0.06 * (1 - smoothstep(pos.x / 0.4)));
        }
        return arr;
      }

      function frame(now) {
        requestAnimationFrame(frame);
        if (document.hidden || !width || !height) {
          lastFrameTime = now;
          return;
        }

        const dt = Math.max(0.001, Math.min(0.05, (now - lastFrameTime) / 1000));
        lastFrameTime = now;

        simTime += dt * speedMult;
        if (revealProgress < 1) {
          revealProgress = Math.min(1, revealProgress + dt / 2.6);
          sky.style.setProperty("--sky-light", revealProgress.toFixed(4));
          bloomCanvas.style.opacity = (0.08 + 0.34 * smoothstep((revealProgress - 0.38) / 0.62)).toFixed(4);
        }

        // Snapshot pointer delta for this frame
        let framePtr = null;
        if (pointer.active) {
          const spd = Math.hypot(pointer.dx, pointer.dy);
          const clamp = spd > 0 ? Math.min(1, 90 / spd) : 1;
          framePtr = {
            x: pointer.x,
            y: pointer.y,
            dx: pointer.dx * clamp,
            dy: pointer.dy * clamp,
          };
          pointer.dx = 0;
          pointer.dy = 0;
        }

        const domeSpan = Math.max(width, Math.min(1.46 * height, 1.7 * width));
        const mapX = (u) => width / 2 + (u - 0.5) * domeSpan;
        const scaleUnit = Math.sqrt((domeSpan * height) / (1920 * 1080));

        if (revealProgress < 1 && !revealThresholds) {
          revealThresholds = computeThresholds(mapX);
        }

        const revealGate = smoothstep(revealProgress / 0.055);
        const bloomScaleX = bloomCanvas.width / width;
        const bloomScaleY = bloomCanvas.height / height;

        mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mainCtx.clearRect(0, 0, width, height);
        mainCtx.globalCompositeOperation = "lighter";

        bloomCtx.setTransform(1, 0, 0, 1, 0, 0);
        bloomCtx.clearRect(0, 0, bloomCanvas.width, bloomCanvas.height);
        bloomCtx.globalCompositeOperation = "screen";

        const dustSizeMult = 2.6 * scaleUnit;
        const orbSizeMult = 7.2 * scaleUnit;

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          if (revealThresholds && revealProgress <= revealThresholds[i]) continue;
          const revealAlpha = revealThresholds ? revealGate * smoothstep((revealProgress - revealThresholds[i]) / 0.24) : 1;

          const life = (p.age + simTime / p.lifetime) % 1;
          const isDust = p.kind === "dust";

          let lifeOpacity = 1;
          let lifeSize = 1;
          if (isDust) {
            const fadeIn = smoothstep(life / 0.06);
            const fadeOut = 1 - smoothstep((life - 0.45) / 0.55);
            lifeOpacity = fadeIn * fadeOut;
            lifeSize = (0.5 + 0.5 * fadeIn) * Math.sqrt(fadeOut);
          }

          if (revealAlpha * lifeOpacity * p.alpha < 0.005) continue;

          const proj = projectParticle(p, life);
          let sx = mapX(proj.x);
          let sy = proj.y * height;

          const pert = updatePerturbation(i, sx, sy, (isDust ? 1.0 : 0.45) * proj.size, dt, framePtr);
          let energyBoost = 0;
          if (pert) {
            sx += pert.x;
            sy += pert.y;
            energyBoost = pert.energy;
          }

          const rad = p.radius * lifeSize * proj.size * (isDust ? dustSizeMult : orbSizeMult) * (1 + 0.28 * energyBoost);
          if (sx + rad < 0 || sx - rad > width || sy + rad < 0 || sy - rad > height) continue;

          const twinkle = 1 + 0.055 * Math.sin(1.7 * simTime + 100 * p.longitude);
          const alpha = p.alpha * lifeOpacity * twinkle * revealAlpha * (1 + 0.45 * energyBoost);

          if (!isDust) {
            mainCtx.globalCompositeOperation = "source-over";
            drawSprite(mainCtx, sprites.orb[p.tint], sx, sy, rad, alpha);
            mainCtx.globalCompositeOperation = "lighter";
            continue;
          }

          const mip = rad < 3 ? 0 : rad < 6 ? 1 : rad < 12 ? 2 : 3;
          drawSprite(mainCtx, sprites.dust[p.tint][mip], sx, sy, rad, alpha);

          // Additive atmospheric bloom on every 6th dust star
          if (!p.crossing && i % 6 === 0) {
            const bx = sx * bloomScaleX;
            const by = sy * bloomScaleY;
            const bStrength =
              alpha *
              (1 - life) *
              (0.14 + (1 / (1 + 3 * proj.depth ** 2)) * (0.22 + 0.85 * Math.exp(-((p.longitude / 0.42) ** 2))));
            if (bStrength > 0.015) {
              drawSprite(bloomCtx, sprites.bloom[p.tint], bx, by, 26 * scaleUnit * bloomScaleX, 0.35 * bStrength);
            }
          }
        }

        // Apex lens flare
        const focusReveal = smoothstep((revealProgress - 0.16) / 0.28);
        if (focusReveal > 0) {
          const flareR = 210 * scaleUnit * (1 + 0.025 * Math.sin(0.66 * simTime));
          mainCtx.globalCompositeOperation = "screen";
          drawSprite(mainCtx, sprites.focus, mapX(FOCUS_POS.x), height * FOCUS_POS.y, flareR, focusReveal);
        }
      }

      requestAnimationFrame(frame);
    })();
