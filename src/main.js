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
    
    const room = new THREE.Group();
    scene.add(room);
    
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ color: 0x777777 })
    );
    floor.rotation.x = -Math.PI / 2;
    room.add(floor);
    
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ color: 0xcccccc })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 3;
    room.add(ceiling);
    
    function wall(width, height, x, y, z, rotationY, color) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshStandardMaterial({ color })
      );
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotationY;
      room.add(mesh);
    }
    wall(10, 3, 0, 1.5, -5, 0, 0x888899);
    wall(10, 3, 0, 1.5, 5, Math.PI, 0x888899);
    wall(10, 3, -5, 1.5, 0, Math.PI / 2, 0x999999);
    wall(10, 3, 5, 1.5, 0, -Math.PI / 2, 0x999999);
    
    // Player camera
    let yaw = 0;
    let pitch = 0;
    function rotateCamera(dx, dy) {
      yaw -= dx;
      pitch = Math.max(-1.4, Math.min(1.4, pitch - dy));
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    
    // Phone-shake jump. Motion access is enabled by the first screen touch
    // so iOS can show its required permission prompt without adding a button.
    let motionEnabled = false;
    let lastShakeTime = 0;
    let lastMotionSample = null;
    let verticalVelocity = 0;
    const groundY = 1.6;
    let grounded = true;

    function jump() {
      if (!grounded) return;
      grounded = false;
      verticalVelocity = 4.8;
    }

    function handleDeviceMotion(event) {
      const acceleration = event.acceleration;
      let strength = 0;

      if (acceleration && acceleration.x !== null &&
          acceleration.y !== null && acceleration.z !== null) {
        strength = Math.hypot(acceleration.x, acceleration.y, acceleration.z);
      } else {
        // Fallback for browsers that only expose acceleration including gravity.
        const sample = event.accelerationIncludingGravity;
        if (!sample || sample.x === null || sample.y === null || sample.z === null) return;
        const current = { x: sample.x, y: sample.y, z: sample.z };
        if (lastMotionSample) {
          strength = Math.hypot(
            current.x - lastMotionSample.x,
            current.y - lastMotionSample.y,
            current.z - lastMotionSample.z
          );
        }
        lastMotionSample = current;
      }

      const now = performance.now();
      if (strength > 13.5 && now - lastShakeTime > 650) {
        lastShakeTime = now;
        jump();
      }
    }

    async function enableMotionJump() {
      if (motionEnabled || !('DeviceMotionEvent' in window)) return;
      try {
        if (typeof DeviceMotionEvent.requestPermission === 'function') {
          const permission = await DeviceMotionEvent.requestPermission();
          if (permission !== 'granted') return;
        }
        window.addEventListener('devicemotion', handleDeviceMotion, { passive: true });
        motionEnabled = true;
      } catch (error) {
        console.warn('Motion controls could not be enabled:', error);
      }
    }
    document.addEventListener('pointerdown', enableMotionJump, { once: true });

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

      // Simple grounded jump physics, with a ceiling limit.
      if (!grounded) {
        verticalVelocity -= 13 * delta;
        camera.position.y += verticalVelocity * delta;
        if (camera.position.y <= groundY) {
          camera.position.y = groundY;
          verticalVelocity = 0;
          grounded = true;
        } else if (camera.position.y >= 2.65) {
          camera.position.y = 2.65;
          verticalVelocity = Math.min(0, verticalVelocity);
        }
      }

      // Keep the player inside the 10 x 10 room for now.
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -5 + playerRadius, 5 - playerRadius);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -5 + playerRadius, 5 - playerRadius);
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
