/**
 * Land Stack 3D - Interactive 3D .GLB Hero Stage
 * Powered by Three.js & GLTFLoader with toy_paper_globe.glb model
 * Seamless interactive rotation, drag physics, custom .glb drop/upload, and MapLibre 3D Fly-In trigger
 */

(function () {
  'use strict';

  let scene, camera, renderer;
  let earthModel = null;
  let earthGroup = null;
  let starField = null;
  let animFrameId = null;
  let isSpinning = true;
  let spinBoostRemaining = 0;

  // Mouse / Touch interaction state
  let isDragging = false;
  let dragDistance = 0;
  let previousMousePosition = { x: 0, y: 0 };
  let targetRotationY = 0;
  let targetRotationX = 0;
  let currentRotationY = 0;
  let currentRotationX = 0;
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2(-999, -999);

  // Camera framing inside #glbViewport
  const DEFAULT_CAM_Z = 2.65;

  document.addEventListener('DOMContentLoaded', () => {
    initGlobeStage();
    setupStageEventListeners();
  });

  function initGlobeStage() {
    const container = document.getElementById('earth-canvas-container');
    const canvas = document.getElementById('earth-webgl-canvas');
    if (!container || !canvas || typeof THREE === 'undefined') return;

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 360;

    // 1. Scene & Camera
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 1000);
    camera.position.set(0, 0, DEFAULT_CAM_Z);

    // 2. WebGL Renderer
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;

    // 3. Globe Group centered cleanly in hero stage
    earthGroup = new THREE.Group();
    earthGroup.rotation.z = -0.18;
    earthGroup.position.set(0, 0, 0);
    scene.add(earthGroup);

    // 4. Crisp Studio & Cosmic Lighting
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5, 4, 5);
    scene.add(keyLight);

    const ambientLight = new THREE.AmbientLight(0xe4e1ed, 1.3);
    scene.add(ambientLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.4);
    rimLight.position.set(-5, 1, -4);
    scene.add(rimLight);

    const limeFill = new THREE.PointLight(0xbef264, 0.65, 30);
    limeFill.position.set(3, -2, 3);
    scene.add(limeFill);

    // 5. Subtle Starfield backdrop
    createStarfield();

    // 6. Load toy_paper_globe.glb exclusively
    loadGlobeModel('assets/models/toy_paper_globe.glb', 'toy_paper_globe.glb');

    // 7. ResizeObserver so Three.js always fits #glbViewport cleanly
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => onWindowResize()).observe(container);
    }
    window.addEventListener('resize', onWindowResize);

    // 8. Start loop
    animate();
  }

  function createStarfield() {
    const starCount = 650;
    const starGeometry = new THREE.BufferGeometry();
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount; i++) {
      const radius = 25 + Math.random() * 35;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);

      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = radius * Math.cos(phi);

      const cRand = Math.random();
      if (cRand > 0.75) {
        starColors[i * 3] = 0.13; starColors[i * 3 + 1] = 0.83; starColors[i * 3 + 2] = 0.93; // cyan
      } else if (cRand > 0.55) {
        starColors[i * 3] = 0.75; starColors[i * 3 + 1] = 0.95; starColors[i * 3 + 2] = 0.39; // lime
      } else {
        starColors[i * 3] = 0.92; starColors[i * 3 + 1] = 0.92; starColors[i * 3 + 2] = 0.96;
      }
    }

    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

    const starMaterial = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.8
    });

    starField = new THREE.Points(starGeometry, starMaterial);
    scene.add(starField);
  }

  function loadGlobeModel(primaryPath, displayLabel) {
    if (typeof THREE.GLTFLoader === 'undefined') {
      console.warn('THREE.GLTFLoader not loaded, creating fallback sphere');
      createFallbackGlobe();
      return;
    }

    const loader = new THREE.GLTFLoader();
    const paths = primaryPath.startsWith('blob:')
      ? [primaryPath]
      : [primaryPath, 'toy_paper_globe.glb'];

    function tryLoad(idx) {
      if (idx >= paths.length) {
        createFallbackGlobe();
        return;
      }

      loader.load(
        paths[idx],
        (gltf) => {
          if (earthModel && earthGroup) {
            earthGroup.remove(earthModel);
          }

          earthModel = gltf.scene;

          // Normalize scale accurately across nested GLTF matrices
          earthModel.updateMatrixWorld(true);
          const rawBox = new THREE.Box3().setFromObject(earthModel);
          const size = new THREE.Vector3();
          rawBox.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 1.62 / maxDim;
          earthModel.scale.set(scale, scale, scale);

          // Re-center after scaling
          earthModel.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(earthModel);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          earthModel.position.sub(center);

          // Preserve unlit textures cleanly & sharpen filtering
          earthModel.traverse((child) => {
            if (child.isMesh && child.material) {
              if ('roughness' in child.material) child.material.roughness = 0.65;
              if ('metalness' in child.material) child.material.metalness = 0.05;
              if (child.material.map) {
                child.material.map.anisotropy = 8;
              }
              child.material.needsUpdate = true;
            }
          });

          earthModel.rotation.y = 1.15;
          earthGroup.add(earthModel);

          const stageLabel = document.getElementById('glbStageLabel');
          const statusEl = document.getElementById('glbFileStatus');
          if (stageLabel) stageLabel.textContent = `3D .GLB HERO STAGE • ${(displayLabel || 'TOY_PAPER_GLOBE.GLB').toUpperCase()}`;
          if (statusEl) statusEl.innerHTML = `Active 3D model: <code class="font-mono text-vibrant-lime">${displayLabel || 'toy_paper_globe.glb'}</code> • Drag to spin or click to Fly-In`;

          hideLoadingSpinner();
          console.log('✅ 3D Globe Model loaded:', paths[idx]);
        },
        undefined,
        () => {
          tryLoad(idx + 1);
        }
      );
    }

    tryLoad(0);
  }

  function createFallbackGlobe() {
    if (earthModel) return;
    const geometry = new THREE.SphereGeometry(0.8, 48, 48);
    const material = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      wireframe: true
    });
    earthModel = new THREE.Mesh(geometry, material);
    earthGroup.add(earthModel);
    hideLoadingSpinner();
  }

  function hideLoadingSpinner() {
    const spinner = document.getElementById('earth-loading-spinner');
    if (spinner) spinner.style.display = 'none';
  }

  function animate() {
    animFrameId = requestAnimationFrame(animate);

    if (earthModel && !isDragging) {
      if (spinBoostRemaining > 0) {
        earthModel.rotation.y += 0.05;
        spinBoostRemaining -= 1;
      } else if (isSpinning) {
        earthModel.rotation.y += 0.0035;
      }
    }

    currentRotationY += (targetRotationY - currentRotationY) * 0.08;
    currentRotationX += (targetRotationX - currentRotationX) * 0.08;
    if (earthGroup) {
      earthGroup.rotation.y = currentRotationY;
      earthGroup.rotation.x = currentRotationX;
    }

    if (starField) {
      starField.rotation.y -= 0.0004;
    }

    if (earthModel) {
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(earthGroup.children, true);
      const canvas = document.getElementById('earth-webgl-canvas');
      if (canvas) {
        canvas.style.cursor = intersects.length > 0 && !isDragging ? 'pointer' : (isDragging ? 'grabbing' : 'grab');
      }
    }

    renderer.render(scene, camera);
  }

  function onWindowResize() {
    const container = document.getElementById('earth-canvas-container');
    if (!container || !renderer || !camera) return;

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 360;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  function setupStageEventListeners() {
    const container = document.getElementById('earth-canvas-container');
    if (container) {
      container.addEventListener('mousedown', (e) => {
        isDragging = true;
        dragDistance = 0;
        previousMousePosition = { x: e.clientX, y: e.clientY };
      });

      window.addEventListener('mousemove', (e) => {
        const rect = container.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (!isDragging) return;
        const deltaX = e.clientX - previousMousePosition.x;
        const deltaY = e.clientY - previousMousePosition.y;
        dragDistance += Math.hypot(deltaX, deltaY);

        targetRotationY += deltaX * 0.006;
        targetRotationX += deltaY * 0.004;
        targetRotationX = Math.max(-0.7, Math.min(0.7, targetRotationX));
        previousMousePosition = { x: e.clientX, y: e.clientY };
      });

      window.addEventListener('mouseup', () => {
        isDragging = false;
      });

      container.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          isDragging = true;
          dragDistance = 0;
          previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      });

      window.addEventListener('touchmove', (e) => {
        if (!isDragging || e.touches.length !== 1) return;
        const deltaX = e.touches[0].clientX - previousMousePosition.x;
        const deltaY = e.touches[0].clientY - previousMousePosition.y;
        dragDistance += Math.hypot(deltaX, deltaY);

        targetRotationY += deltaX * 0.007;
        targetRotationX += deltaY * 0.005;
        targetRotationX = Math.max(-0.7, Math.min(0.7, targetRotationX));
        previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      });

      window.addEventListener('touchend', () => {
        isDragging = false;
      });

      // Clicking the globe itself launches the Orbit Viewer in Fullscreen + Fly-In
      container.addEventListener('click', () => {
        if (dragDistance > 8) return;
        raycaster.setFromCamera(mouse, camera);
        if (earthGroup) {
          const intersects = raycaster.intersectObjects(earthGroup.children, true);
          if (intersects.length > 0 && typeof window.launchOrbitalExplorer === 'function') {
            window.launchOrbitalExplorer();
          }
        }
      });
    }
  }

  // Public helpers for UI buttons & dropzone
  window.toggleGlbSpin = function () {
    isSpinning = !isSpinning;
    const btn = document.getElementById('btn-rotate-3d');
    if (btn) {
      btn.textContent = isSpinning ? 'Pause 3D' : 'Rotate 3D';
    }
  };

  window.nudgeGlbSpin = function (frames = 45) {
    spinBoostRemaining = frames;
  };

  window.loadCustomGlbFile = function (file) {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    loadGlobeModel(objectUrl, file.name);
  };
})();
