// Physical active-perception robot prototype.
// The robot scans, records observations, then approaches objects to inspect them.
export function createActivePerceptionAgent(THREE, scene, room, statusElement) {
  const robot = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.38, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x269b9e, metalness: 0.2, roughness: 0.55 })
  );
  shell.position.y = 0.42;
  robot.add(shell);

  const head = new THREE.Group();
  head.position.set(0, 0.72, -0.02);
  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xe8edf0 })
  );
  head.add(headMesh);
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x35eaff })
  );
  eye.position.set(0, 0.015, -0.17);
  head.add(eye);
  robot.add(head);

  for (const x of [-0.2, 0.2]) {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0x20252a })
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.16, 0);
    robot.add(wheel);
  }

  robot.position.set(0, 0, 1.8);
  scene.add(robot);

  // Two test objects give the robot something to discover.
  const key = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xe2b12d, metalness: 0.7, roughness: 0.28 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 8, 16), brass);
  ring.position.x = -0.12;
  key.add(ring);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.055, 0.055), brass);
  stem.position.x = 0.12;
  key.add(stem);
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.055), brass);
  tooth.position.set(0.23, -0.065, 0);
  key.add(tooth);
  key.position.set(2.1, 0.42, -2.2);
  room.add(key);

  const cabinet = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1.25, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x654b39 })
  );
  cabinet.position.set(-2, 0.625, -2.2);
  room.add(cabinet);

  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xa8adb2, metalness: 0.5 })
  );
  plate.position.set(-2, 0.7, -1.93);
  room.add(plate);

  const raycaster = new THREE.Raycaster();
  const memory = { observations: [], facts: [], hypotheses: [] };
  let known = new Set();
  let phase = "idle";
  let phaseTime = 0;
  let scanDirection = 1;
  let target = null;
  let completed = false;

  function say(message) {
    if (statusElement) statusElement.textContent = message;
  }

  function scan() {
    const origin = new THREE.Vector3();
    head.getWorldPosition(origin);
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(
      head.getWorldQuaternion(new THREE.Quaternion())
    );
    raycaster.set(origin, direction);
    raycaster.far = 4.5;
    const hits = raycaster.intersectObjects([key, cabinet, plate], true);
    if (!hits.length) {
      say("Robot: scanning… nothing identified yet");
      return;
    }

    let object = hits[0].object;
    while (object.parent && object.parent !== room) object = object.parent;
    const name = object === key ? "brass key" : object === cabinet ? "wooden cabinet" : "metal plate";
    const confidence = known.has(name) ? 0.92 : 0.62;
    known.add(name);
    memory.observations.push({ object: name, confidence, at: Math.round(performance.now()) });
    if (confidence > 0.8 && !memory.facts.includes(name)) memory.facts.push(name);
    say("Robot: I see a " + name + " (" + Math.round(confidence * 100) + "% sure)");
  }

  function start() {
    memory.observations.length = 0;
    memory.facts.length = 0;
    memory.hypotheses.length = 0;
    known = new Set();
    completed = false;
    phase = "scan";
    phaseTime = 0;
    robot.position.set(0, 0, 1.8);
    robot.rotation.y = 0;
    head.rotation.y = 0;
    scanDirection = 1;
    say("Robot: beginning room survey…");
  }

  function update(delta) {
    if (phase === "idle" || phase === "done") return;
    phaseTime += delta;

    if (phase === "scan") {
      head.rotation.y += scanDirection * delta * 1.25;
      if (head.rotation.y > 0.9) scanDirection = -1;
      if (head.rotation.y < -0.9) scanDirection = 1;
      if (Math.floor(phaseTime * 2) !== Math.floor((phaseTime - delta) * 2)) scan();
      if (phaseTime > 5) {
        phase = "approach-key";
        phaseTime = 0;
        target = new THREE.Vector3(1.45, 0, -1.35);
        say("Robot: I noticed a metallic object. Moving closer to inspect…");
      }
      return;
    }

    if (phase === "approach-key" || phase === "approach-cabinet") {
      const offset = target.clone().sub(robot.position);
      offset.y = 0;
      if (offset.length() < 0.13) {
        phase = phase === "approach-key" ? "inspect-key" : "inspect-cabinet";
        phaseTime = 0;
        head.rotation.y = 0;
      } else {
        const distance = Math.min(offset.length(), delta * 0.7);
        offset.normalize();
        robot.position.addScaledVector(offset, distance);
        robot.rotation.y = Math.atan2(-offset.x, -offset.z);
      }
      return;
    }

    if (phase === "inspect-key" && phaseTime > 2) {
      if (!memory.facts.includes("brass key")) memory.facts.push("brass key");
      say("Robot: confirmed a brass key. Now I'll check the cabinet…");
      phase = "approach-cabinet";
      phaseTime = 0;
      target = new THREE.Vector3(-1.25, 0, -1.35);
      return;
    }

    if (phase === "inspect-cabinet" && phaseTime > 2.5) {
      phase = "done";
      completed = true;
      say("Robot: survey complete. I found a key and a cabinet.");
    }
  }

  return {
    start,
    update,
    getMemory() {
      return {
        observations: memory.observations.slice(),
        facts: memory.facts.slice(),
        hypotheses: memory.hypotheses.slice(),
        completed
      };
    }
  };
}
