import * as THREE from './three/three.module.js';

export function createOffice(container, rooms, onSelect, onUnavailable) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor('#101f1a');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  container.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', onUnavailable, { once: true });

  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 120);
  const materials = new Map();
  const geometries = new Map();
  const livingRooms = new Map();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.03);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const roomWidth = 5;
  const roomDepth = 4.6;
  const cameraPosition = { x: 0, z: 0, distance: 32, azimuth: .53 };
  const target = { ...cameraPosition };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;
  let dragging;
  const center = new THREE.Vector3();
  const portraits = new Map();
  const loader = new THREE.TextureLoader();
  const atlases = ['office-team.webp', 'office-team-extra.webp'].map(name => {
    const atlas = loader.load(new URL('img/' + name, import.meta.url).href, draw);
    atlas.colorSpace = THREE.SRGBColorSpace;
    return atlas;
  });

  function material(color) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .78 }));
    return materials.get(color);
  }

  function box(parent, [width, height, depth], [x, y, z], color, shadow = true) {
    const key = width + ':' + height + ':' + depth;
    if (!geometries.has(key)) geometries.set(key, new THREE.BoxGeometry(width, height, depth));
    const mesh = new THREE.Mesh(geometries.get(key), typeof color === 'string' ? material(color) : color);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function plant(room, x, z) {
    box(room, [.34, .32, .34], [x, .18, z], '#af8b71');
    const greenery = new THREE.Mesh(new THREE.IcosahedronGeometry(.32, 1), material('#567554'));
    greenery.scale.y = 1.35;
    greenery.position.set(x, .59, z);
    greenery.castShadow = true;
    room.add(greenery);
  }

  function person(room, x, z, color) {
    const head = new THREE.Mesh(new THREE.SphereGeometry(.18, 12, 8), material('#a9765a'));
    head.position.set(x, 1.14, z);
    room.add(head);
    box(room, [.32, .37, .25], [x, .85, z], color);
    box(room, [.44, .12, .45], [x, .52, z], '#344039');
  }

  function desk(room, x, z, color) {
    box(room, [1.45, .09, .72], [x, .78, z], '#86624b');
    for (const side of [-.6, .6]) box(room, [.075, .72, .54], [x + side, .39, z], '#3f4940');
    box(room, [.6, .34, .085], [x, 1.04, z - .24], '#273f39');
    box(room, [.53, .27, .025], [x, 1.04, z - .183], color, false);
    box(room, [.46, .025, .14], [x, .84, z + .13], '#3f4940', false);
    person(room, x, z + .59, color);
  }

  function meeting(room) {
    box(room, [2.1, .09, 1.0], [0, .77, -.32], '#8a674d');
    box(room, [.36, .7, .43], [0, .38, -.32], '#403f34');
    person(room, -.63, .59, '#526656');
    person(room, .65, .59, '#b08e69');
    box(room, [2.5, .69, .09], [0, 1.22, -1.9], '#283e35');
    box(room, [1.95, .07, .035], [0, 1.32, -1.84], '#8cb5a1', false);
    box(room, [1.1, .07, .035], [-.42, 1.08, -1.84], '#b6a084', false);
  }

  function roomAt(room, index) {
    const x = (index % 3 - 1) * 5.25;
    const z = index < 3 ? -3.14 : 3.14;
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    world.add(group);
    const surface = new THREE.Color('#a28e78').lerp(new THREE.Color(room.color), .27);
    const highlighted = new THREE.MeshStandardMaterial({ color: surface, roughness: .85 });
    box(group, [roomWidth, .11, roomDepth], [0, -.026, 0], highlighted, false);
    box(group, [roomWidth, .15, .11], [0, .12, 2.23], '#a28564');
    box(group, [roomWidth, 1.55, .12], [0, .82, -2.24], '#aca38c');
    box(group, [roomWidth, .09, .16], [0, 1.62, -2.24], '#7b705e');
    box(group, [.11, .91, 4.49], [-2.44, .48, 0], '#b9b19c');
    box(group, [.11, .34, 4.49], [2.44, .2, 0], '#b9b19c');
    for (let i = -1.65; i < 2; i += 1.12) {
      box(group, [.038, 1.03, .045], [2.44, .58, i], '#68786b');
    }
    if (room.id === 'management') {
      meeting(group);
    } else if (room.id === 'reception' || room.id === 'operations') {
      desk(group, .84, -.75, room.color);
      box(group, [1.5, .25, .64], [-.95, .36, .85], '#5f7261');
      box(group, [1.52, .35, .13], [-.95, .52, 1.21], '#536756');
      box(group, [.7, .34, .42], [-.95, .2, -.07], '#96755b');
      box(group, [1.5, .63, .36], [-.9, .32, -1.84], '#8b7863');
    } else {
      desk(group, -1.05, -.68, room.color);
      desk(group, 1.04, -.68, room.color);
      box(group, [2.15, .39, .43], [0, .23, 1.35], '#a6957b');
    }
    plant(group, -1.92, -1.74);
    const heads = room.roles.map((role, i) => {
      const extra = role.portrait >= 12;
      const index = extra ? role.portrait - 12 : role.portrait;
      const columns = extra ? 3 : 4;
      const rows = extra ? 2 : 3;
      const tile = atlases[Number(extra)].clone();
      tile.repeat.set(1 / columns, 1 / rows);
      tile.offset.set(index % columns / columns, (rows - 1 - Math.floor(index / columns)) / rows);
      const portrait = new THREE.Sprite(new THREE.SpriteMaterial({ map: tile, toneMapped: false, depthTest: false }));
      portrait.position.set((i - 1) * 1.06, 2.14, -.25);
      portrait.scale.setScalar(.65);
      portrait.renderOrder = 2;
      portrait.visible = false;
      group.add(portrait);
      return portrait;
    });
    portraits.set(room.id, heads);
    livingRooms.set(room.id, { x, z, highlighted, color: room.color });
  }

  const ambient = new THREE.HemisphereLight('#e6f5ec', '#776a50', 2.3);
  world.add(ambient);
  const sunlight = new THREE.DirectionalLight('#fff4d6', 3.1);
  sunlight.position.set(-8, 14, 6);
  sunlight.castShadow = true;
  Object.assign(sunlight.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, far: 40 });
  sunlight.shadow.mapSize.set(1024, 1024);
  sunlight.shadow.bias = -.001;
  world.add(sunlight);
  box(world, [16.5, .41, 11.65], [0, -.32, 0], '#343d34');
  box(world, [16.1, .09, 1.62], [0, -.045, 0], '#ad9e83', false);
  box(world, [16.15, .07, .08], [0, .008, 0], '#dcc69b', false);
  for (const [index, room] of rooms.entries()) roomAt(room, index);

  function render() {
    frame = 0;
    let moving = false;
    for (const key of Object.keys(target)) {
      const difference = target[key] - cameraPosition[key];
      moving ||= !reduceMotion && Math.abs(difference) > .004;
      cameraPosition[key] = reduceMotion || Math.abs(difference) <= .004 ? target[key] : cameraPosition[key] + difference * .18;
    }
    const { x, z, distance, azimuth } = cameraPosition;
    camera.position.set(x + Math.sin(azimuth) * distance * .74, distance * .67, z + Math.cos(azimuth) * distance * .74);
    camera.lookAt(center.set(x, 0, z));
    renderer.render(world, camera);
    if (moving) draw();
  }

  function draw() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function size() {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    draw();
  }
  new ResizeObserver(size).observe(container);
  size();

  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') return;
    dragging = { x: event.clientX, azimuth: target.azimuth };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging || Math.abs(event.clientX - dragging.x) < 5) return;
    dragging.moved = true;
    target.azimuth = dragging.azimuth - (event.clientX - dragging.x) * .009;
    draw();
  });
  canvas.addEventListener('pointercancel', () => { dragging = null; });
  canvas.addEventListener('pointerup', event => {
    const moved = dragging?.moved;
    dragging = null;
    if (moved) return;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    const y = -(event.clientY - bounds.top) / bounds.height * 2 + 1;
    ray.setFromCamera({ x, y }, camera);
    if (!ray.ray.intersectPlane(floor, hit)) return;
    for (const [id, room] of livingRooms) {
      if (Math.abs(hit.x - room.x) < roomWidth / 2 && Math.abs(hit.z - room.z) < roomDepth / 2) {
        onSelect(id);
        break;
      }
    }
  });

  function showPortraits(id) {
    for (const [key, tiles] of portraits) for (const tile of tiles) tile.visible = key === id;
  }

  return {
    overview() {
      Object.assign(target, { x: 0, z: 0, distance: 32, azimuth: .53 });
      for (const room of livingRooms.values()) room.highlighted.emissive.set('#000000');
      showPortraits(null);
      draw();
    },
    rotate() {
      target.azimuth += Math.PI / 4;
      draw();
    },
    select(id) {
      const room = livingRooms.get(id);
      for (const item of livingRooms.values()) item.highlighted.emissive.set('#000000');
      room.highlighted.emissive.set(room.color).multiplyScalar(.16);
      showPortraits(id);
      Object.assign(target, { x: room.x, z: room.z, distance: 17 });
      draw();
    }
  };
}
