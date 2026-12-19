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
    
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    if (renderer.domElement) renderer.domElement.addEventListener('pointerdown', (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    window.addEventListener('pointercancel', () => { dragging = false; });
    window.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      rotateCamera(dx * 0.005, dy * 0.005);
    });
    
    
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
