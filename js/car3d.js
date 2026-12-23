/**
 * ZK AUTOHUB — REAL 3D MERCEDES-BENZ VEHICLE ATELIER
 * Theme-Based Model Selection:
 *   - Dark Mode: assets/models/Mercedes_Benz_Black.glb
 *   - Light Mode: assets/models/Mercedes_Benz_White.glb
 * 
 * Preserves original models, original geometries, original PBR materials,
 * textures, paint, and hierarchy without artificial recoloring or primitive substitutes.
 * Fully interactive with 360° auto-rotation, OrbitControls, presets, and caching.
 */

(function () {
  'use strict';

  const container = document.getElementById('car-3d-canvas');
  if (!container) return;

  const loadingOverlay = document.getElementById('canvas-loading-overlay');
  const angleDisplay = document.getElementById('deck-angle');
  const autoRotateBtn = document.getElementById('btn-auto-rotate');
  const resetBtn = document.getElementById('btn-reset-view');
  const frontViewBtn = document.getElementById('btn-front-view');
  const sideViewBtn = document.getElementById('btn-side-view');
  const zoomInBtn = document.getElementById('btn-zoom-in');
  const zoomOutBtn = document.getElementById('btn-zoom-out');

  // Verify Three.js availability
  if (typeof THREE === 'undefined') {
    console.error('Three.js library is not loaded.');
    if (loadingOverlay) {
      loadingOverlay.innerHTML = '<p class="loader-text text-red">3D WebGL library not found.</p>';
    }
    return;
  }

  /* ==========================================================================
     1. SCENE, CAMERA & RENDERER INITIALIZATION
     ========================================================================== */
  const scene = new THREE.Scene();
  scene.background = null; // Transparent to blend seamlessly with .stage-wrapper

  const width = container.clientWidth || 600;
  const height = container.clientHeight || 380;

  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
  const initialCameraPos = new THREE.Vector3(4.2, 1.35, 4.3);
  camera.position.copy(initialCameraPos);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('outputEncoding' in renderer && THREE.sRGBEncoding) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }

  container.appendChild(renderer.domElement);

  /* ==========================================================================
     2. ORBIT CONTROLS & USER INTERACTION
     ========================================================================== */
  let controls = null;
  let isAutoRotating = true;
  let userInteracting = false;
  let interactionTimeout = null;

  if (typeof THREE.OrbitControls !== 'undefined') {
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.6;
    controls.maxDistance = 8.5;
    controls.minPolarAngle = Math.PI / 4.5; // Prevent awkward extreme top-down roof angle
    controls.maxPolarAngle = Math.PI / 2 - 0.04; // Prevent camera clipping below floor
    controls.target.set(0, 0.62, 0);

    controls.addEventListener('start', () => {
      userInteracting = true;
      if (interactionTimeout) clearTimeout(interactionTimeout);
    });

    controls.addEventListener('end', () => {
      // Resume auto rotation after 3.5s of inactivity
      interactionTimeout = setTimeout(() => {
        userInteracting = false;
      }, 3500);
    });
  }

  /* ==========================================================================
     3. STUDIO LIGHTING RIG & GROUND TURNTABLE
     ========================================================================== */
  // Soft ambient light
  const ambientLight = new THREE.AmbientLight(0xcfd8dc, 0.8);
  scene.add(ambientLight);

  // Subtle red ambient light (signature brand glow)
  const redAmbientLight = new THREE.AmbientLight(0xE53935, 0.28);
  scene.add(redAmbientLight);

  // Key light: overhead directional light from front-right
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
  keyLight.position.set(5.5, 8.5, 5.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  // Front low highlight: catches the Mercedes front grille and chrome star
  const frontHighlightLight = new THREE.DirectionalLight(0xffffff, 1.25);
  frontHighlightLight.position.set(0, 1.2, 6.0);
  scene.add(frontHighlightLight);

  // Studio rim light: red accent light from rear-left to carve silhouette
  const redRimLight = new THREE.DirectionalLight(0xE53935, 2.2);
  redRimLight.position.set(-5.5, 3.8, -5.5);
  scene.add(redRimLight);

  // Side fill light: cool soft reflection on side panels
  const fillLight = new THREE.DirectionalLight(0x90caf9, 0.95);
  fillLight.position.set(-5.0, 4.0, 4.0);
  scene.add(fillLight);

  // Under-chassis red glow spotlight
  const redUnderGlow = new THREE.PointLight(0xE53935, 1.5, 6.0);
  redUnderGlow.position.set(0, 0.15, 0);
  scene.add(redUnderGlow);

  // Ground turntable shadow deck
  const shadowGeo = new THREE.PlaneGeometry(7.5, 7.5);
  const textureLoader = new THREE.TextureLoader();
  const shadowTex = textureLoader.load('assets/textures/shadow.png', () => {
    renderer.render(scene, camera);
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.01;
  scene.add(shadowMesh);

  // Turntable circular ring on floor
  const ringGeo = new THREE.RingGeometry(2.78, 2.81, 64);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x292B30,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.45
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.015;
  scene.add(ringMesh);

  /* ==========================================================================
     4. THEME-BASED STUDIO LIGHTING ADAPTATION
     ========================================================================== */
  function applyThemeLighting(theme) {
    if (theme === 'dark') {
      // Dark Mode Studio: Crisp highlights, rim reflections, deep contrast
      ambientLight.color.setHex(0xcfd8dc);
      ambientLight.intensity = 0.8;
      redAmbientLight.intensity = 0.28;

      keyLight.color.setHex(0xffffff);
      keyLight.intensity = 1.6;
      keyLight.position.set(5.5, 8.5, 5.0);

      frontHighlightLight.intensity = 1.25;

      redRimLight.intensity = 2.2;
      redRimLight.position.set(-5.5, 3.8, -5.5);

      fillLight.color.setHex(0x90caf9);
      fillLight.intensity = 0.95;

      redUnderGlow.intensity = 1.5;

      shadowMat.opacity = 0.85;
      ringMat.color.setHex(0x292B30);
      ringMat.opacity = 0.45;

      renderer.toneMappingExposure = 1.22;
    } else {
      // Light Mode Studio: Balanced natural studio lighting, soft shadows
      ambientLight.color.setHex(0xffffff);
      ambientLight.intensity = 0.95;
      redAmbientLight.intensity = 0.12;

      keyLight.color.setHex(0xffffff);
      keyLight.intensity = 1.25;
      keyLight.position.set(5.0, 8.0, 5.0);

      frontHighlightLight.intensity = 0.65;

      redRimLight.intensity = 1.35;
      redRimLight.position.set(-5.0, 3.5, -5.0);

      fillLight.color.setHex(0xffffff);
      fillLight.intensity = 0.7;

      redUnderGlow.intensity = 0.75;

      shadowMat.opacity = 0.6;
      ringMat.color.setHex(0xCBD5E1);
      ringMat.opacity = 0.55;

      renderer.toneMappingExposure = 1.05;
    }
  }

  /* ==========================================================================
     5. VEHICLE MODEL MANAGEMENT & CACHING
     - Dark Mode: assets/models/Mercedes_Benz_Black.glb
     - Light Mode: assets/models/Mercedes_Benz_White.glb
     - Original geometry, materials, textures, and proportions 100% preserved.
     ========================================================================== */
  const carGroup = new THREE.Group();
  scene.add(carGroup);

  // In-memory cache for both models to make theme switching instantaneous
  const modelCache = {
    dark: null,  // Cached Mercedes_Benz_Black.glb model
    light: null  // Cached Mercedes_Benz_White.glb model
  };

  let currentVehicle = null;
  let activeTheme = null;
  let isFetchingModel = false;

  const gltfLoader = (typeof THREE.GLTFLoader !== 'undefined') ? new THREE.GLTFLoader() : null;

  function loadVehicleForTheme(theme) {
    theme = (theme === 'dark') ? 'dark' : 'light';

    // If the requested model is already active, just refresh lighting and return
    if (activeTheme === theme && currentVehicle) {
      applyThemeLighting(theme);
      return;
    }

    // 1. If already cached in memory, swap instantly without re-downloading
    if (modelCache[theme]) {
      if (currentVehicle) {
        carGroup.remove(currentVehicle);
      }
      currentVehicle = modelCache[theme];
      carGroup.add(currentVehicle);
      activeTheme = theme;
      applyThemeLighting(theme);

      if (loadingOverlay) {
        loadingOverlay.classList.add('loaded');
      }
      return;
    }

    // 2. Fetch the corresponding GLB asset
    if (!gltfLoader) {
      console.error('GLTFLoader not available.');
      if (loadingOverlay) {
        loadingOverlay.innerHTML = '<p class="loader-text text-red">GLTFLoader module missing.</p>';
      }
      return;
    }

    const modelPath = (theme === 'dark')
      ? 'assets/models/Mercedes_Benz_Black.glb'
      : 'assets/models/Mercedes_Benz_White.glb';

    if (loadingOverlay) {
      loadingOverlay.classList.remove('loaded');
      const loaderText = loadingOverlay.querySelector('.loader-text');
      if (loaderText) {
        loaderText.textContent = `LOADING ${theme.toUpperCase()} MERCEDES-BENZ SUV...`;
      }
    }

    isFetchingModel = true;

    gltfLoader.load(
      modelPath,
      (gltf) => {
        isFetchingModel = false;
        const model = gltf.scene;

        // Preserve all original geometry, materials, textures, and hierarchy!
        // Only configure shadows on meshes for realistic rendering
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        // Reset transforms
        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0);
        model.updateMatrixWorld(true);

        // Compute original bounding box
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());

        // Target length ~ 4.2 units for balanced showcase presentation
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetLength = 4.2;
        const scale = targetLength / maxDim;
        model.scale.setScalar(scale);

        // Force world matrix update with new scale
        model.updateMatrixWorld(true);

        // Recompute bounds after scale
        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledCenter = scaledBox.getCenter(new THREE.Vector3());

        // Exact grounding on floor (y = 0) and centering on x and z
        model.position.x = -scaledCenter.x;
        model.position.y = -scaledBox.min.y;
        model.position.z = -scaledCenter.z;

        // Cache loaded model
        modelCache[theme] = model;

        // Only mount if the document theme still matches this load
        const currentDocTheme = (document.documentElement.getAttribute('data-theme') === 'dark') ? 'dark' : 'light';
        if (currentDocTheme === theme) {
          if (currentVehicle) {
            carGroup.remove(currentVehicle);
          }
          currentVehicle = model;
          carGroup.add(currentVehicle);
          activeTheme = theme;
          applyThemeLighting(theme);
        }

        if (loadingOverlay) {
          loadingOverlay.classList.add('loaded');
        }
      },
      (xhr) => {
        // Optional download progress
        if (xhr.lengthComputable && loadingOverlay) {
          const percent = Math.round((xhr.loaded / xhr.total) * 100);
          const loaderText = loadingOverlay.querySelector('.loader-text');
          if (loaderText) {
            loaderText.textContent = `LOADING ${theme.toUpperCase()} SUV: ${percent}%`;
          }
        }
      },
      (error) => {
        isFetchingModel = false;
        console.error('Error loading Mercedes-Benz GLB model from', modelPath, error);
        if (loadingOverlay) {
          loadingOverlay.innerHTML = `
            <div style="text-align:center; padding:16px;">
              <p class="loader-text text-red" style="margin-bottom:8px;">Model asset stream interrupted.</p>
              <button type="button" class="btn btn-outline btn-sm" onclick="location.reload();">Retry Load</button>
            </div>
          `;
        }
      }
    );
  }

  // Determine initial theme (default: 'light')
  const initialTheme = (document.documentElement.getAttribute('data-theme') === 'dark') ? 'dark' : 'light';
  applyThemeLighting(initialTheme);
  loadVehicleForTheme(initialTheme);

  // Listen for global themeChanged events dispatched by theme switcher
  window.addEventListener('themeChanged', (e) => {
    const nextTheme = (e.detail && e.detail.theme) 
      ? e.detail.theme 
      : (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    loadVehicleForTheme(nextTheme);
  });

  /* ==========================================================================
     6. INTERACTION & CAMERA PRESET CONTROLS
     ========================================================================== */
  // Auto Rotate Toggle Button
  if (autoRotateBtn) {
    autoRotateBtn.addEventListener('click', () => {
      isAutoRotating = !isAutoRotating;
      autoRotateBtn.classList.toggle('active', isAutoRotating);
    });
  }

  // Smooth Camera Interpolation Helper
  let targetCameraPos = null;
  function smoothMoveCameraTo(pos) {
    targetCameraPos = pos.clone();
    userInteracting = true;
    if (interactionTimeout) clearTimeout(interactionTimeout);
    interactionTimeout = setTimeout(() => {
      userInteracting = false;
    }, 4000);
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      smoothMoveCameraTo(initialCameraPos);
    });
  }

  if (frontViewBtn) {
    frontViewBtn.addEventListener('click', () => {
      smoothMoveCameraTo(new THREE.Vector3(3.6, 1.25, 4.0));
    });
  }

  if (sideViewBtn) {
    sideViewBtn.addEventListener('click', () => {
      smoothMoveCameraTo(new THREE.Vector3(5.5, 1.20, 0.1));
    });
  }

  if (zoomInBtn) {
    zoomInBtn.addEventListener('click', () => {
      if (!controls) return;
      const dir = camera.position.clone().sub(controls.target).normalize();
      const newPos = camera.position.clone().sub(dir.multiplyScalar(0.7));
      if (newPos.distanceTo(controls.target) >= controls.minDistance) {
        smoothMoveCameraTo(newPos);
      }
    });
  }

  if (zoomOutBtn) {
    zoomOutBtn.addEventListener('click', () => {
      if (!controls) return;
      const dir = camera.position.clone().sub(controls.target).normalize();
      const newPos = camera.position.clone().add(dir.multiplyScalar(0.7));
      if (newPos.distanceTo(controls.target) <= controls.maxDistance) {
        smoothMoveCameraTo(newPos);
      }
    });
  }

  /* ==========================================================================
     7. ANIMATION & TURNTABLE RENDER LOOP
     ========================================================================== */
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);

    const delta = clock.getDelta();

    // Smooth camera transition toward target preset if active
    if (targetCameraPos) {
      camera.position.lerp(targetCameraPos, 0.08);
      if (camera.position.distanceTo(targetCameraPos) < 0.05) {
        targetCameraPos = null;
      }
    }

    // Auto-rotation around vehicle turntable axis (slow, premium rotation)
    if (isAutoRotating && !userInteracting) {
      carGroup.rotation.y += delta * 0.28;
    }

    // Update orbit controls damping
    if (controls) {
      controls.update();
    }

    // Update real-time azimuth angle readout
    if (angleDisplay) {
      const totalAngle = (carGroup.rotation.y * 180 / Math.PI) % 360;
      const positiveAngle = totalAngle < 0 ? (totalAngle + 360) : totalAngle;
      angleDisplay.textContent = `Angle: ${Math.round(positiveAngle)}°`;
    }

    renderer.render(scene, camera);
  }

  animate();

  /* ==========================================================================
     8. RESPONSIVE RESIZE HANDLER (ResizeObserver & Window)
     ========================================================================== */
  function handleResize() {
    if (!container) return;
    const newWidth = container.clientWidth;
    const newHeight = container.clientHeight;
    if (newWidth <= 0 || newHeight <= 0) return;

    camera.aspect = newWidth / newHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(newWidth, newHeight, false);
  }

  if (typeof window.ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      handleResize();
    });
    ro.observe(container);
  }
  window.addEventListener('resize', handleResize);

})();
