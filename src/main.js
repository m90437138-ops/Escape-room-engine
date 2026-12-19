async function startEngine() {
  try {
    const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222831);
    
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 1.6, 0);
    camera.rotation.order = 'YXZ';
    
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const gameElement = document.getElementById('game');
    renderer.setSize(gameElement.clientWidth, gameElement.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('views').appendChild(renderer.domElement);
    
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 2));
    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(4, 8, 5);
    scene.add(light);
    
    // Parkour test course: open-air platforms arranged in a forward route.
    const course = new THREE.Group();
    scene.add(course);
    scene.background = new THREE.Color(0x9bb9d0);
    scene.fog = new THREE.Fog(0x9bb9d0, 28, 75);
    const platformMaterial = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
    const platforms = [];
    function platform(x, top, z, width, depth, color, label) {
      const height = 0.35;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), platformMaterial(color));
      mesh.position.set(x, top - height / 2, z);
      course.add(mesh);
      platforms.push({ x, z, halfW: width / 2, halfD: depth / 2, top });
      if (label) {
        const marker = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.035, 0.08), platformMaterial(0xffffff));
        marker.position.set(x, top + 0.025, z + depth * 0.28);
        course.add(marker);
      }
      return mesh;
    }
    // Start, warm-up stones, rising staircase, long jump, precision route, finish.
    platform(0, 0, 0, 5, 5, 0x536879, true);
    platform(0, 0.25, -4.2, 2.8, 2.4, 0x4f9e91, true);
    platform(1.5, 0.5, -7.5, 2.4, 2.2, 0x4f9e91, true);
    platform(-0.2, 0.75, -10.8, 2.4, 2.2, 0x4f9e91, true);
    platform(-0.2, 1.05, -14.0, 3.0, 2.4, 0xd5a84b, true);
    platform(-0.2, 1.05, -19.0, 4.0, 3.0, 0xd58b4b, true);
    platform(-1.8, 1.35, -23.0, 1.8, 1.8, 0x8b83c7, true);
    platform(0.0, 1.65, -26.0, 1.8, 1.8, 0x8b83c7, true);
    platform(1.8, 1.95, -29.0, 1.8, 1.8, 0x8b83c7, true);
    platform(1.8, 1.95, -33.0, 4.5, 4.0, 0x5c9b65, true);
    // Simple distant scenery gives the course a horizon without obstructing play.
    const sun = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffe4a3 }));
    sun.position.set(-12, 16, -42);
    course.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x526b62, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -14, -18);
    course.add(ground);
    
    // Player camera
    let yaw = 0;
    let pitch = 0;
    function rotateCamera(dx, dy) {
      yaw -= dx;
      pitch = Math.max(-1.4, Math.min(1.4, pitch - dy));
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    
    // Tilt-to-jump: in landscape, use the gamma axis.
    // Calibrate the starting angle, jump after an 11-degree tilt, and
    // re-arm after returning close to the starting angle.
    let motionEnabled = false;
    let jumpTiltReference = null;
    let lastJumpBeta = null;
    let jumpTiltArmed = true;
    let verticalVelocity = 0;
    let groundY = 1.6;
    let grounded = true;

    function jump() {
      if (!grounded) return;
      grounded = false;
      verticalVelocity = 4.8;
    }

    async function enableMotionJump() {
      if (motionEnabled || !('DeviceOrientationEvent' in window)) return;
      try {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
          const permission = await DeviceOrientationEvent.requestPermission();
          if (permission !== 'granted') return;
        }
        window.addEventListener('deviceorientation', handleTiltSample, { passive: true });
        motionEnabled = true;
        setLabStatus('Tilt controls connected. Tilt forward or backward to jump.');
      } catch (error) {
        console.warn('Tilt controls could not be enabled:', error);
      }
    }
    document.addEventListener('pointerdown', enableMotionJump, { once: true });

    // Motion Lab: record a short tilt sequence and compare future attempts.
    const labToggle = document.getElementById('motion-lab-toggle');
    const labPanel = document.getElementById('motion-lab');
    const labStatus = document.getElementById('motion-lab-status');
    const labTilt = document.getElementById('motion-lab-tilt');
    const recordButton = document.getElementById('motion-record');
    const testButton = document.getElementById('motion-test');
    let labMode = 'idle';
    let capture = [];
    let savedGesture = null;
    let lastCaptureSample = 0;
    const captureLength = 20;
    const captureInterval = 80;

    function setLabStatus(message) {
      if (labStatus) labStatus.textContent = message;
    }

    // DeviceOrientation beta/gamma axes trade places when the phone
    // rotates between portrait and landscape. Keep the lab axes consistent.
    function getTiltAxes(rawBeta, rawGamma) {
      const isLandscape = window.matchMedia('(orientation: landscape)').matches;
      return isLandscape
        ? { beta: rawBeta, gamma: rawGamma }
        : { beta: rawGamma, gamma: rawBeta };
    }

    function handleTiltSample(event) {
      if (event.beta === null || event.gamma === null) return;
      const axes = getTiltAxes(event.beta, event.gamma);
      const beta = axes.beta;
      const gamma = axes.gamma;
      const orientationName = window.matchMedia('(orientation: landscape)').matches ? 'Landscape' : 'Portrait';
      if (labTilt) labTilt.textContent = `${orientationName} · Beta: ${beta.toFixed(0)}°   Gamma: ${gamma.toFixed(0)}°`;

      // Jump from the gamma axis while the phone is landscape.
      if (window.matchMedia('(orientation: landscape)').matches) {
        // DeviceOrientation beta can jump by ~180° when gamma crosses
        // its ±90° singularity. Treat that as a coordinate flip, not a tilt.
        const betaFlipped = lastJumpBeta !== null && Math.abs(beta - lastJumpBeta) > 90;
        lastJumpBeta = beta;
        if (betaFlipped) {
          jumpTiltReference = gamma;
          jumpTiltArmed = false;
        } else {
          if (jumpTiltReference === null) jumpTiltReference = gamma;
          const tiltFromStart = Math.abs(gamma - jumpTiltReference);
          if (tiltFromStart >= 8 && jumpTiltArmed) {
            jumpTiltArmed = false;
            jump();
          } else if (tiltFromStart <= 7) {
            jumpTiltArmed = true;
          }
        }
      } else {
        jumpTiltReference = null;
        lastJumpBeta = null;
        jumpTiltArmed = true;
      }

      if (labMode === 'idle') return;
      const now = performance.now();
      if (now - lastCaptureSample < captureInterval) return;
      lastCaptureSample = now;

      if (capture.length === 0) {
        capture.push({ beta: 0, gamma: 0 });
      } else {
        capture.push({
          beta: beta - capture[0].rawBeta,
          gamma: gamma - capture[0].rawGamma
        });
      }
      if (capture.length === 1) {
        capture[0].rawBeta = beta;
        capture[0].rawGamma = gamma;
      }
      if (capture.length >= captureLength) {
        const signature = capture.map(point => ({ beta: point.beta, gamma: point.gamma }));
        if (labMode === 'record') {
          savedGesture = signature;
          setLabStatus('Gesture saved in this session. Press Test, then repeat it.');
        } else if (labMode === 'test') {
          let total = 0;
          for (let i = 0; i < captureLength; i++) {
            const db = signature[i].beta - savedGesture[i].beta;
            const dg = signature[i].gamma - savedGesture[i].gamma;
            total += db * db + dg * dg;
          }
          const error = Math.sqrt(total / (captureLength * 2));
          setLabStatus(error < 16 ? `Match! Similarity error: ${error.toFixed(1)}°` : `Not quite — error: ${error.toFixed(1)}°. Try the motion again.`);
        }
        labMode = 'idle';
        capture = [];
        recordButton.disabled = false;
        testButton.disabled = !savedGesture;
      }
    }


    function handleScreenOrientationChange() {
      if (labMode !== 'idle') {
        labMode = 'idle';
        capture = [];
        recordButton.disabled = false;
        testButton.disabled = !savedGesture;
        setLabStatus('Orientation changed. Recording cancelled — start again in this orientation.');
      } else {
        setLabStatus('Orientation changed. Beta and Gamma axes have been remapped.');
      }
    }
    window.addEventListener('orientationchange', handleScreenOrientationChange);
    window.addEventListener('resize', handleScreenOrientationChange);

    labToggle.addEventListener('click', () => {
      labPanel.classList.toggle('is-open');
      if (labPanel.classList.contains('is-open') && !motionEnabled) {
        setLabStatus('Allow motion access when your browser asks, then record a gesture.');
      }
    });

    recordButton.addEventListener('click', () => {
      if (!motionEnabled) {
        setLabStatus('Motion sensors are not available or permission was denied. Reload and allow motion access.');
        return;
      }
      capture = [];
      lastCaptureSample = 0;
      labMode = 'record';
      recordButton.disabled = true;
      testButton.disabled = true;
      setLabStatus('Recording for about 1.6 seconds — move the phone now.');
    });

    testButton.addEventListener('click', () => {
      if (!savedGesture || !motionEnabled) return;
      capture = [];
      lastCaptureSample = 0;
      labMode = 'test';
      recordButton.disabled = true;
      testButton.disabled = true;
      setLabStatus('Testing for about 1.6 seconds — repeat your saved movement.');
    });


    // Look: drag on the right side on touch devices, or anywhere with a mouse.
    // Only the first active look pointer may turn the camera.
    // Ignore additional touches until that pointer is released.
    let lookPointer = null;
    let lastX = 0;
    let lastY = 0;
    renderer.domElement.addEventListener('pointerdown', (event) => {
      if (lookPointer !== null) return;
      if (event.pointerType === 'touch' && event.clientX < window.innerWidth * 0.48) return;
      lookPointer = event.pointerId;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    });
    function releaseLookPointer(event) {
      if (event.pointerId !== lookPointer) return;
      lookPointer = null;
    }
    window.addEventListener('pointerup', releaseLookPointer);
    window.addEventListener('pointercancel', releaseLookPointer);
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId !== lookPointer) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      rotateCamera(dx * 0.005, dy * 0.005);
    });

    // Movement joystick and keyboard input.
    const stick = document.getElementById('move-stick');
    const knob = document.getElementById('stick-knob');
    let stickPointer = null;
    let moveX = 0;
    let moveY = 0;
    let joystickHidden = false;
    let lastStickTap = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    const keys = Object.create(null);
    const stickRadius = 42;

    // Double-tap the joystick area to hide it; double-tap the same
    // bottom-left area again to bring it back.
    stick.addEventListener('pointerdown', (event) => {
      const now = performance.now();
      const closeToLastTap = Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 38;
      if (now - lastStickTap < 360 && closeToLastTap) {
        joystickHidden = !joystickHidden;
        stick.classList.toggle('is-hidden', joystickHidden);
        moveX = 0;
        moveY = 0;
        knob.style.transform = 'translate(0px, 0px)';
        lastStickTap = 0;
        event.preventDefault();
        return;
      }
      lastStickTap = now;
      lastTapX = event.clientX;
      lastTapY = event.clientY;
    }, true);

    function updateStick(event) {
      const rect = stick.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      let dx = event.clientX - centerX;
      let dy = event.clientY - centerY;
      const distance = Math.hypot(dx, dy);
      if (distance > stickRadius) {
        dx = dx / distance * stickRadius;
        dy = dy / distance * stickRadius;
      }
      moveX = dx / stickRadius;
      moveY = dy / stickRadius;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    }

    stick.addEventListener('pointerdown', (event) => {
      if (joystickHidden) return;
      event.preventDefault();
      stickPointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      updateStick(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (!joystickHidden && event.pointerId === stickPointer) updateStick(event);
    });
    function releaseStick(event) {
      if (event.pointerId !== stickPointer) return;
      stickPointer = null;
      moveX = 0;
      moveY = 0;
      knob.style.transform = 'translate(0px, 0px)';
    }
    stick.addEventListener('pointerup', releaseStick);
    stick.addEventListener('pointercancel', releaseStick);

    window.addEventListener('keydown', (event) => {
      keys[event.key.toLowerCase()] = true;
    });
    window.addEventListener('keyup', (event) => {
      keys[event.key.toLowerCase()] = false;
    });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') {
        event.preventDefault();
        jump();
      }
    });
    window.addEventListener('blur', () => {
      for (const key in keys) keys[key] = false;
      moveX = 0;
      moveY = 0;
      knob.style.transform = 'translate(0px, 0px)';
    });

    const velocity = new THREE.Vector3();
    const desiredVelocity = new THREE.Vector3();
    const clock = new THREE.Clock();
    const walkSpeed = 2.6;
    const playerRadius = 0.38;
    function updateMovement(delta) {
      let inputX = moveX;
      let inputForward = -moveY;
      if (keys.w || keys.arrowup) inputForward += 1;
      if (keys.s || keys.arrowdown) inputForward -= 1;
      if (keys.d || keys.arrowright) inputX += 1;
      if (keys.a || keys.arrowleft) inputX -= 1;

      const inputLength = Math.hypot(inputX, inputForward);
      if (inputLength > 1) {
        inputX /= inputLength;
        inputForward /= inputLength;
      }

      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      desiredVelocity.set(
        (rightX * inputX + forwardX * inputForward) * walkSpeed,
        0,
        (rightZ * inputX + forwardZ * inputForward) * walkSpeed
      );

      const blend = 1 - Math.exp(-12 * delta);
      velocity.lerp(desiredVelocity, blend);
      camera.position.x += velocity.x * delta;
      camera.position.z += velocity.z * delta;

      // Jump physics plus top-surface landing on parkour platforms.
      if (!grounded) {
        const previousFeet = camera.position.y - 1.6;
        verticalVelocity -= 13 * delta;
        camera.position.y += verticalVelocity * delta;
        const currentFeet = camera.position.y - 1.6;
        if (verticalVelocity <= 0) {
          let landingTop = null;
          for (const p of platforms) {
            const inside = Math.abs(camera.position.x - p.x) <= p.halfW - playerRadius * 0.35 &&
              Math.abs(camera.position.z - p.z) <= p.halfD - playerRadius * 0.35;
            if (inside && previousFeet >= p.top - 0.12 && currentFeet <= p.top + 0.08) {
              if (landingTop === null || p.top > landingTop) landingTop = p.top;
            }
          }
          if (landingTop !== null) {
            groundY = landingTop + 1.6;
            camera.position.y = groundY;
            verticalVelocity = 0;
            grounded = true;
          }
        }
        // Falling off the course returns the player to the start platform.
        if (camera.position.y < -10) {
          camera.position.set(0, 1.6, 0);
          groundY = 1.6;
          verticalVelocity = 0;
          grounded = true;
          velocity.set(0, 0, 0);
        }
      }
    }
    
    
    function resizeRenderer() {
      const width = gameElement.clientWidth;
      const height = gameElement.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    window.addEventListener('resize', resizeRenderer);
    if ('ResizeObserver' in window) {
      new ResizeObserver(resizeRenderer).observe(gameElement);
    }
    
    function animate() {
      requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      updateMovement(delta);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, gameElement.clientWidth, gameElement.clientHeight);
      renderer.render(scene, camera);
    }
    animate();
    
  } catch (error) {
    console.error("Escape Room Engine failed to start:", error);
    const panel = document.createElement("div");
    panel.style.cssText = "position:fixed;inset:12px;z-index:99999;padding:18px;background:#210d0d;color:#fff;border:2px solid #f66;border-radius:12px;font:14px/1.5 monospace;white-space:pre-wrap;overflow:auto;";
    panel.textContent = "ENGINE ERROR\n\n" + (error?.stack || error?.message || String(error));
    document.body.appendChild(panel);
  }
}
startEngine();
