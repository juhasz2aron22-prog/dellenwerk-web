// ============================================================
// DELLENWERK — lebende Lackbühne + Interaktionen
// Three.js (ESM via importmap) + GSAP/ScrollTrigger + Lenis (UMD via <script>)
// ============================================================
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

/* ---------------------------------------------------------
   1) Smooth scroll (Lenis) -> drives ScrollTrigger
--------------------------------------------------------- */
let lenis = null;
function initLenis() {
  if (reduceMotion || !window.Lenis) return;
  lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true });
  window.__lenis = lenis;
  lenis.on("scroll", () => ScrollTrigger && ScrollTrigger.update());
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

/* ---------------------------------------------------------
   2) Three.js — die Lackbühne
   Ein gewölbtes Panel mit Klarlack-Material; Hagel-Dellen
   werden per Vertex-Displacement (uHeal 0->1) ausgeglättet.
--------------------------------------------------------- */
const Stage = (() => {
  const canvas = document.getElementById("bg-canvas");
  if (!canvas) return { setState: () => {}, setHeal: () => {} };

  let renderer, scene, camera, mesh, material, raf;
  const uniforms = {
    uHeal: { value: 0 },        // 0 = beschädigt, 1 = repariert
    uDamage: { value: 1.0 },    // master amplitude
    uTime: { value: 0 },
    uShape: { value: 0 },       // 0 hail, 1 scratch, 2 glass, 3 satin
    uLight: { value: 0 },       // moving light bar position 0..1
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let healTarget = 0; // for manual toggle

  let supported = true;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) { supported = false; }
  if (!supported || !renderer) { canvas.style.display = "none"; return { setState: () => {}, setHeal: () => {} }; }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 5.2);

  // Studio environment for believable clearcoat reflections (no external file)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  // PDR light bar
  const bar = new THREE.RectAreaLight(0xffffff, 8, 6, 0.35);
  bar.position.set(0, 1.6, 2.2);
  bar.lookAt(0, 0, 0);
  scene.add(bar);
  const key = new THREE.DirectionalLight(0xffe9d6, 1.1); key.position.set(3, 4, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xf5c400, 0.5); rim.position.set(-4, -2, 2); scene.add(rim);
  scene.add(new THREE.AmbientLight(0x202a33, 0.6));

  // curved panel
  const geo = new THREE.PlaneGeometry(7.4, 4.6, 220, 150);
  material = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f14, metalness: 0.92, roughness: 0.22,
    clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.15,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHeal = uniforms.uHeal;
    shader.uniforms.uDamage = uniforms.uDamage;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uShape = uniforms.uShape;

    const head = `
      uniform float uHeal; uniform float uDamage; uniform float uTime; uniform float uShape;
      float hash(float n){ return fract(sin(n)*43758.5453123); }
      // dent field height at plane coord p (~ -1..1 range), returns negative (inward)
      float dentField(vec2 p){
        float dmg = uDamage * (1.0 - uHeal);
        if (dmg < 0.0001) return 0.0;
        float h = 0.0;
        if (uShape < 0.5) {                 // HAIL: cluster of round dents
          for (int i = 0; i < 26; i++){
            float fi = float(i);
            vec2 c = vec2(hash(fi*1.7)*2.0-1.0, hash(fi*3.3+0.5)*1.4-0.7);
            float r = mix(0.05, 0.13, hash(fi*5.1));
            float d = length(p - c);
            h -= exp(-(d*d)/(r*r)) * mix(0.7,1.0,hash(fi*9.2));
          }
          h *= 0.16;
        } else if (uShape < 1.5) {          // SCRATCH: a few thin grooves
          for (int i = 0; i < 4; i++){
            float fi = float(i);
            float yoff = hash(fi*2.2)*1.2-0.6;
            float ang = (hash(fi*4.4)-0.5)*0.5;
            float line = p.y - yoff - p.x*ang;
            h -= exp(-(line*line)/0.0009) * 0.10 * smoothstep(1.0,0.2,abs(p.x));
          }
        } else if (uShape < 2.5) {          // GLASS: radial star crack
          float d = length(p*vec2(1.0,1.2));
          float a = atan(p.y,p.x);
          float star = abs(sin(a*5.0));
          h -= exp(-(d*d)/0.02) * 0.22;
          h -= smoothstep(0.0,0.45,0.45-d) * star * 0.05;
        } else {                            // SATIN: gentle worn texture
          h -= (sin(p.x*9.0)*sin(p.y*7.0)) * 0.012;
        }
        return h * dmg;
      }
    `;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + head)
      .replace("#include <beginnormal_vertex>", `
        vec2 pp = position.xy / vec2(3.7, 2.3);
        float e = 0.012;
        float h0 = dentField(pp);
        float hx = dentField(pp + vec2(e,0.0));
        float hy = dentField(pp + vec2(0.0,e));
        vec3 objectNormal = normalize(vec3(-(hx-h0)/e, -(hy-h0)/e, 1.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( 1.0, 0.0, 0.0 );
        #endif
      `)
      .replace("#include <begin_vertex>", `
        // base gentle curvature + dent displacement
        float curve = -(pp.x*pp.x*0.35 + pp.y*pp.y*0.25);
        vec3 transformed = vec3( position.x, position.y, position.z + curve + h0 );
      `);
  };

  mesh = new THREE.Mesh(geo, material);
  mesh.rotation.set(-0.12, -0.18, 0.04);
  scene.add(mesh);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // shift panel slightly right on wide screens so text has room
    mesh.position.x = w > 900 ? 1.1 : 0;
    mesh.position.y = w > 900 ? 0.1 : 0.4;
    const s = w > 900 ? 1 : 0.82; mesh.scale.set(s, s, s);
  }
  resize();
  window.addEventListener("resize", resize);
  // Robust sizing: fires immediately with the real layout size even if the
  // page first rendered in a zero-size (headless/preview) context.
  if (window.ResizeObserver) new ResizeObserver(resize).observe(document.documentElement);

  window.addEventListener("pointermove", (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
  });

  const clock = new THREE.Clock();
  let lastW = 0, lastH = 0;
  function render() {
    raf = requestAnimationFrame(render);
    // bulletproof sizing: keep the drawing buffer in sync with the viewport
    // every frame (handles zero-size init and any missed resize event).
    if (window.innerWidth !== lastW || window.innerHeight !== lastH) {
      lastW = window.innerWidth; lastH = window.innerHeight;
      if (lastW > 0 && lastH > 0) resize();
    }
    const t = clock.getElapsedTime();
    uniforms.uTime.value = t;
    // ease heal toward manual target if no scroll-scrub active
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    if (!reduceMotion) {
      mesh.rotation.y = -0.18 + pointer.x * 0.12;
      mesh.rotation.x = -0.12 - pointer.y * 0.08;
    }
    bar.position.x = Math.sin(t * 0.35) * 3.2;
    bar.position.y = 1.6 + Math.cos(t * 0.25) * 0.5;
    bar.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  render();

  if (reduceMotion) uniforms.uHeal.value = 1;

  return {
    setHeal(v) { uniforms.uHeal.value = v; },
    healTo(v, dur = 0.8) {
      if (!gsap) { uniforms.uHeal.value = v; return; }
      gsap.to(uniforms.uHeal, { value: v, duration: reduceMotion ? 0 : dur, ease: "expo.out" });
    },
    setState(shape, { roughness, damage } = {}) {
      if (gsap && !reduceMotion) {
        gsap.to(uniforms.uShape, { value: shape, duration: 0.4 });
        if (damage != null) gsap.to(uniforms.uDamage, { value: damage, duration: 1.0 });
        if (roughness != null) gsap.to(material, { roughness, duration: 1.0 });
      } else {
        uniforms.uShape.value = shape;
        if (damage != null) uniforms.uDamage.value = damage;
        if (roughness != null) material.roughness = roughness;
      }
    },
  };
})();

/* ---------------------------------------------------------
   3) Header, mobile nav
--------------------------------------------------------- */
const header = document.querySelector(".site-header");
const onScroll = () => { if (header) header.classList.toggle("scrolled", window.scrollY > 40); };
onScroll(); window.addEventListener("scroll", onScroll, { passive: true });

const toggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");
if (toggle && navLinks) {
  toggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    document.body.classList.toggle("nav-open", open);
  });
  navLinks.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => { navLinks.classList.remove("open"); document.body.classList.remove("nav-open"); })
  );
}

/* ---------------------------------------------------------
   4) Live opening-hours badge  (Mo–Do 07–17, Fr 07–15)
--------------------------------------------------------- */
(function openingHours() {
  const dots = document.querySelectorAll("[data-live-dot]");
  const labels = document.querySelectorAll("[data-live-label]");
  if (!dots.length) return;
  const now = new Date();
  const day = now.getDay(); // 0 Sun ... 6 Sat
  const h = now.getHours() + now.getMinutes() / 60;
  let open = false;
  if (day >= 1 && day <= 4) open = h >= 7 && h < 17;
  else if (day === 5) open = h >= 7 && h < 15;
  dots.forEach((d) => d.classList.add(open ? "open" : "closed"));
  labels.forEach((l) => (l.textContent = open ? "Jetzt geöffnet" : "Gerade geschlossen"));
})();

/* ---------------------------------------------------------
   5) Hero headline reveal (manual char/line split) + toggle
--------------------------------------------------------- */
function splitReveal() {
  if (!gsap || reduceMotion) return;
  document.querySelectorAll("[data-split]").forEach((el) => {
    const lines = el.querySelectorAll(".ln > span");
    gsap.from(lines, { yPercent: 110, duration: 0.9, ease: "expo.out", stagger: 0.08, delay: 0.15 });
  });
}

const toggleBtns = document.querySelectorAll(".hero-toggle button");
if (toggleBtns.length) {
  toggleBtns.forEach((b) =>
    b.addEventListener("click", () => {
      toggleBtns.forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      Stage.healTo(b.dataset.heal === "repaired" ? 1 : 0, 0.9);
    })
  );
}

/* ---------------------------------------------------------
   6) ScrollTrigger choreography
--------------------------------------------------------- */
// IntersectionObserver is immune to viewport-height quirks and fires for
// elements already in view — more robust than ScrollTrigger for one-shot reveals.
function onceInView(el, cb, opts = { rootMargin: "0px 0px -12% 0px", threshold: 0.05 }) {
  if (!("IntersectionObserver" in window)) { cb(); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { cb(); io.disconnect(); } });
  }, opts);
  io.observe(el);
}
function whileInView(el, onIn, onOut, opts = { rootMargin: "-30% 0px -30% 0px" }) {
  if (!("IntersectionObserver" in window)) { onIn(); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) onIn(); else if (onOut) onOut(); });
  }, opts);
  io.observe(el);
}

function buildScroll() {
  // ---- reveals (IntersectionObserver) ----
  document.querySelectorAll(".reveal").forEach((el) => {
    if (reduceMotion) { el.classList.add("is-in"); return; }
    onceInView(el, () => {
      if (gsap) gsap.to(el, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out" });
      else el.classList.add("is-in");
    });
  });

  // ---- surface-state switches (IntersectionObserver) ----
  document.querySelectorAll("[data-surface]").forEach((el) => {
    const shape = parseFloat(el.dataset.surface);
    const damage = el.dataset.damage ? parseFloat(el.dataset.damage) : 1.0;
    const roughness = el.dataset.roughness ? parseFloat(el.dataset.roughness) : 0.22;
    whileInView(el, () => { Stage.setState(shape, { damage, roughness }); });
  });

  // ---- process steps lit (IntersectionObserver) ----
  document.querySelectorAll(".proc-step").forEach((s, i) => {
    if (reduceMotion) { s.classList.add("lit"); return; }
    onceInView(s, () => setTimeout(() => s.classList.add("lit"), i * 120), { rootMargin: "0px 0px -20% 0px", threshold: 0.1 });
  });

  // ---- counters (IntersectionObserver) ----
  document.querySelectorAll("[data-count]").forEach((el) => {
    const target = parseFloat(el.dataset.count);
    onceInView(el, () => {
      if (reduceMotion || !gsap) { el.textContent = target; return; }
      const o = { v: 0 };
      gsap.to(o, { v: target, duration: 1.4, ease: "power2.out", onUpdate: () => { el.textContent = Math.round(o.v); } });
    }, { threshold: 0.4 });
  });

  if (!gsap || !ScrollTrigger) return;

  // ---- hero heal scrub (needs scroll progress -> ScrollTrigger) ----
  const hero = document.querySelector("[data-hero]");
  if (hero && !reduceMotion) {
    ScrollTrigger.create({
      trigger: hero, start: "top top", end: "bottom top", scrub: 0.6,
      onUpdate: (self) => { if (!document.querySelector(".hero-toggle button.on[data-heal='repaired']")) Stage.setHeal(self.progress); },
    });
  }

  // ---- process axis fill scrub ----
  const axis = document.querySelector(".axis-fill");
  const procWrap = document.querySelector(".process");
  if (axis && procWrap && !reduceMotion) {
    gsap.to(axis, { width: "100%", ease: "none",
      scrollTrigger: { trigger: procWrap, start: "top 70%", end: "bottom 60%", scrub: 0.5 } });
  } else if (axis) { axis.style.width = "100%"; }

  // Recompute ScrollTrigger positions whenever the viewport size settles
  // (guards against an initial refresh at zero/headless height).
  let lastH = window.innerHeight;
  const refresh = () => { if (window.innerHeight !== lastH) { lastH = window.innerHeight; ScrollTrigger.refresh(); } };
  window.addEventListener("resize", () => ScrollTrigger.refresh());
  if (window.ResizeObserver) new ResizeObserver(refresh).observe(document.documentElement);
}

/* ---------------------------------------------------------
   7) Magnetic CTAs + mm rail readout
--------------------------------------------------------- */
function magnetic() {
  if (reduceMotion || !gsap || !window.matchMedia("(pointer:fine)").matches) return;
  document.querySelectorAll("[data-magnetic]").forEach((el) => {
    const xTo = gsap.quickTo(el, "x", { duration: 0.4, ease: "expo.out" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.4, ease: "expo.out" });
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      xTo(((e.clientX - r.left) / r.width - 0.5) * 12);
      yTo(((e.clientY - r.top) / r.height - 0.5) * 12);
    });
    el.addEventListener("mouseleave", () => { xTo(0); yTo(0); });
  });
}

function mmRail() {
  const out = document.querySelector(".mm-readout");
  if (!out) return;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const mm = max > 0 ? (window.scrollY / max) * 100 : 0;
    out.textContent = mm.toFixed(2) + " mm";
  };
  update(); window.addEventListener("scroll", update, { passive: true });
}

/* ---------------------------------------------------------
   8) Contact form -> mailto fallback
--------------------------------------------------------- */
(function contactForm() {
  const form = document.querySelector("form[data-mailto]");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = new FormData(form);
    const body = [...d.entries()].filter(([k]) => k !== "consent").map(([k, v]) => `${k}: ${v}`).join("\n");
    const subj = encodeURIComponent("Anfrage über dellenwerk.at — " + (d.get("service") || "Schaden"));
    window.location.href = `mailto:office@dellenwerk.at?subject=${subj}&body=${encodeURIComponent(body)}`;
    const note = form.querySelector("[data-form-note]");
    if (note) note.textContent = "Ihr E-Mail-Programm wurde geöffnet. Alternativ: office@dellenwerk.at";
  });
})();

/* ---------------------------------------------------------
   9) Per-page initial surface state (body[data-surface-mode])
--------------------------------------------------------- */
(function pageState() {
  const m = document.body.dataset.surfaceMode;
  if (!m) return;
  const map = { hail: [0, 1.0, 0.22], scratch: [1, 1.0, 0.22], glass: [2, 1.0, 0.18], satin: [3, 0.6, 0.5], clean: [0, 0.0, 0.18] };
  const [shape, damage, rough] = map[m] || map.hail;
  Stage.setState(shape, { damage, roughness: rough });
  if (m !== "clean") Stage.setHeal(reduceMotion ? 1 : 0.15);
})();

/* ---------------------------------------------------------
   boot
--------------------------------------------------------- */
window.addEventListener("DOMContentLoaded", () => {
  initLenis();
  splitReveal();
  buildScroll();
  magnetic();
  mmRail();
  if (ScrollTrigger) ScrollTrigger.refresh();
});

// Failsafe: never leave content permanently hidden. If a reveal hasn't been
// triggered a few seconds after load (e.g. odd viewport, IO never fired),
// force everything visible.
window.addEventListener("load", () => {
  setTimeout(() => {
    document.querySelectorAll("html.js .reveal").forEach((el) => {
      // Direct, library-independent guarantee — the failsafe must not rely on
      // gsap, since gsap not running is exactly one reason content could be stuck.
      if (parseFloat(getComputedStyle(el).opacity) < 0.9) {
        el.style.setProperty("opacity", "1", "important");
        el.style.setProperty("transform", "none", "important");
      }
    });
  }, 2600);
});
