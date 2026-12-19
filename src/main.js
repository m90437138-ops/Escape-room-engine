import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { createActivePerceptionAgent } from './active-perception-agent.js';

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

document.getElementById('turn-left').addEventListener('click', () => rotateCamera(0.35, 0));
document.getElementById('turn-right').addEventListener('click', () => rotateCamera(-0.35, 0));

let dragging = false;
let lastX = 0;
let lastY = 0;
renderer.domElement.addEventListener('pointerdown', (event) => {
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

// Physical active-perception robot
const status = document.getElementById('status');
const agent = createActivePerceptionAgent(THREE, scene, room, status);
document.getElementById('robot-start').addEventListener('click', () => agent.start());

// VR rendering
let vrMode = false;
const vrFrame = document.getElementById('vr-frame');
const viewsContainer = document.getElementById('views');
const vrButton = document.getElementById('vr-toggle');
const leftCamera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
const rightCamera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);

vrButton.addEventListener('click', () => {
  vrMode = !vrMode;
  document.body.classList.toggle('vr', vrMode);
  vrFrame.classList.toggle('hidden', !vrMode);
  viewsContainer.style.display = vrMode ? 'grid' : 'block';
  viewsContainer.style.gridTemplateColumns = vrMode ? '1fr 1fr' : '1fr';
});

function syncCamera(source, target, eyeOffset) {
  target.position.copy(source.position);
  const offset = new THREE.Vector3(eyeOffset, 0, 0).applyQuaternion(source.quaternion);
  target.position.add(offset);
  target.quaternion.copy(source.quaternion);
  target.fov = source.fov;
  target.near = source.near;
  target.far = source.far;
  target.updateProjectionMatrix();
}

function resizeRenderer() {
  const width = gameElement.clientWidth;
  const height = gameElement.clientHeight;
  if (!vrMode) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  renderer.setSize(width, height, false);
}
window.addEventListener('resize', resizeRenderer);
if ('ResizeObserver' in window) {
  new ResizeObserver(resizeRenderer).observe(gameElement);
}

let previousTime = 0;
function animate(time = 0) {
  requestAnimationFrame(animate);
  const delta = Math.min((time - previousTime) / 1000 || 0, 0.05);
  previousTime = time;
  agent.update(delta);

  if (vrMode) {
    const width = gameElement.clientWidth / 2;
    const height = gameElement.clientHeight;
    leftCamera.aspect = width / height;
    rightCamera.aspect = width / height;
    syncCamera(camera, leftCamera, -0.032);
    syncCamera(camera, rightCamera, 0.032);
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.render(scene, leftCamera);
    renderer.setViewport(width, 0, width, height);
    renderer.setScissor(width, 0, width, height);
    renderer.render(scene, rightCamera);
  } else {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, gameElement.clientWidth, gameElement.clientHeight);
    renderer.render(scene, camera);
  }
}
animate();
