
import * as THREE from "three";

// ============================================
// THE GATED COMMUNITY
// MAIN GAME ENGINE - VERSION 0.1
// ============================================

// SCENE
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03050a);
scene.fog = new THREE.FogExp2(0x03050a, 0.015);

const camera = new THREE.PerspectiveCamera(
  75, innerWidth / innerHeight, 0.1, 250
);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;

document.querySelector("#game").prepend(renderer.domElement);

// ============================================
// LIGHTING
// ============================================

// ============================================
// DARK NIGHT LIGHTING - VERSION 0.2
// ============================================

scene.add(
  new THREE.HemisphereLight(
    0x526078,
    0x080a0b,
    0.18
  )
);

const moon = new THREE.DirectionalLight(
  0x8292b5,
  0.32
);
moon.position.set(-35, 55, 25);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -75;
moon.shadow.camera.right = 75;
moon.shadow.camera.top = 75;
moon.shadow.camera.bottom = -75;

scene.add(moon);

// ============================================
// PLAYER
// ============================================

const player = {
  pos: new THREE.Vector3(0, 1.7, 23),
  yaw: 0,
  pitch: 0,
  speed: 5.2
};

const keys = {};
const colliders = [];
const interactables = [];
const pickups = [];
const monsterHouses = [];
const stairHouses = [];
const hidingSpots = [];

let isHiding = false;
let currentHidingSpot = null;
let flashlightBeforeHiding = true;

let monsterSearchSpot = null;

let monsterSprintTarget = null;
let monsterSprinting = false;
let monsterSprintTimer = 0;
let monsterSprintCooldown = 7;

let playerFloor = 0;
let playerFloorHeight = 0;

let monsterFloor = 0;
let monsterClimbingStairs = false;

let monsterStairTarget = null;
let monsterStairProgress = 0;
let monsterFloorHeight = 0;
let flashlightOn = true;
let battery = 100;
let gameStarted = false;
let paused = false;
let gateOpen = false;
let hasGateKey = false;
let discoveredCode = false;
let monsterAlert = 0;
let monsterState = "patrol";
let monsterTarget = new THREE.Vector3();
let lastMonsterMessage = 0;
let monsterHouseTarget = null;
let monsterHousePhase = 0;
let monsterHouseWait = 0;
let monsterPreviousHouse = -1;

// MONSTER PATHFINDING
let monsterPath = [];
let monsterPathIndex = 0;
let monsterPathGoal = new THREE.Vector3(9999, 0, 9999);
let monsterPathTimer = 0;
let inventory = [];
let messageTimer = 0;

// ============================================
// MATERIALS AND BUILDING HELPERS
// ============================================

const mat = (color, roughness = 0.9, extra = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    roughness,
    ...extra
  });

const materials = {
  grass: mat(0x18251d),
  road: mat(0x24282b),
  sidewalk: mat(0x55585a),
  wallA: mat(0x77766f),
  wallB: mat(0x686d70),
  roof: mat(0x252a30),
  trim: mat(0xb7b3a8),
  glass: new THREE.MeshStandardMaterial({
    color: 0x101a22,
    emissive: 0x18232b,
    emissiveIntensity: 0.32,
    roughness: 0.25
  }),
  wood: mat(0x382a22),
  metal: mat(0x353b40, 0.55, {
    metalness: 0.55
  }),
  leaf: mat(0x15271d),
  trunk: mat(0x382b20),
  white: mat(0xd0d0c7)
};

function box(name, x, y, z, sx, sy, sz, material, parent = scene, cast = true, receive = true) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(sx, sy, sz),
    material
  );

  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);

  return mesh;
}

function addCollider(x, z, sx, sz, floor = 0) {
  colliders.push({
    x,
    z,
    sx,
    sz,
    floor,
    active: true
  });
}

// ============================================
// TREES
// ============================================

function addTree(x, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.22 * scale,
      0.34 * scale,
      2.3 * scale,
      7
    ),
    materials.trunk
  );

  trunk.position.y = 1.15 * scale;
  trunk.castShadow = true;
  group.add(trunk);

  for (let i = 0; i < 3; i++) {
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(
        (1.35 - i * 0.16) * scale,
        1
      ),
      materials.leaf
    );

    crown.position.set(
      0,
      (2.5 + i * 0.65) * scale,
      0
    );

    crown.castShadow = true;
    group.add(crown);
  }

  addCollider(x, z, 0.8 * scale, 0.8 * scale);
}

// ============================================
// STREETLIGHTS
// ============================================

function addLamp(x, z) {
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 5.5, 8),
    materials.metal
  );

  pole.position.set(x, 2.75, z);
  pole.castShadow = true;
  scene.add(pole);

  const bulb = new THREE.PointLight(
  0xffc98b,
  3.8,
  11,
  2
);

  bulb.position.set(x, 5.35, z);
  scene.add(bulb);

  const shade = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.12, 0.3),
    mat(0x34383b)
  );

  shade.position.set(x, 5.4, z);
  scene.add(shade);
}

// ============================================
// HOUSES
// ============================================



function buildHouse(x, z, index) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);

  const types = [
    { name: "ONE-STORY", width: 10, depth: 8, floors: 1, basement: false },
    { name: "TWO-STORY", width: 10, depth: 8, floors: 2, basement: false },
    { name: "BASEMENT", width: 10, depth: 8, floors: 1, basement: true },
    { name: "LUXURY", width: 12, depth: 9, floors: 2, basement: false }
  ];

  const type = types[index % 4];
  const width = type.width;
  const depth = type.depth;
  const frontZ = -depth / 2;
const wallThickness = 0.35;
const doorWidth = 1.55;

// Shared staircase position
const stairX = -width / 2 + 1.6;
  const wallMat = index % 2 ? materials.wallA : materials.wallB;

  g.userData.houseType = type.name;
  g.userData.floors = type.floors;
  g.userData.hasBasement = type.basement;
  g.userData.houseIndex = index;

  // =========================================
  // INTERIOR FLOOR
  // =========================================

  box(
    "interior floor",
    0, 0.04, 0,
    width - 0.4, 0.16, depth - 0.4,
    materials.sidewalk,
    g
  );

  // =========================================
  // EXTERIOR WALLS
  // Front wall is split to leave a doorway.
  // =========================================

  const sideWidth = (width - doorWidth) / 2;

  // Front wall left and right sections
  for (const side of [-1, 1]) {
    const segmentX = side * (doorWidth / 2 + sideWidth / 2);

    box(
      "front wall",
      segmentX, 2.1, frontZ,
      sideWidth, 4.2, wallThickness,
      wallMat,
      g
    );

    addCollider(
      x + segmentX,
      z + frontZ,
      sideWidth / 2,
      wallThickness / 2
    );
  }

  // Wall above the doorway
  box(
    "front wall above door",
    0, 3.35, frontZ,
    doorWidth, 1.7, wallThickness,
    wallMat,
    g
  );

  // Left and right side walls
  for (const side of [-1, 1]) {
    box(
      "side wall",
      side * width / 2, 2.1, 0,
      wallThickness, 4.2, depth,
      wallMat,
      g
    );

    addCollider(
      x + side * width / 2,
      z,
      wallThickness / 2,
      depth / 2
    );
  }

  // Back wall
  box(
    "back wall",
    0, 2.1, depth / 2,
    width, 4.2, wallThickness,
    wallMat,
    g
  );

  addCollider(
    x,
    z + depth / 2,
    width / 2,
    wallThickness / 2
  );

  // =========================================
// INTERIOR CEILING
// Leave a stairwell opening in two-story houses.
// =========================================

if (type.floors === 2) {
  const holeWidth = 1.9;
  const holeStartZ = -2.8;
  const holeEndZ = 1.5;

  const leftEdge = -width / 2 + 0.175;
  const rightEdge = width / 2 - 0.175;

  const leftWidth = stairX - holeWidth / 2 - leftEdge;
  const rightWidth = rightEdge - (stairX + holeWidth / 2);

  // Left ceiling panel
  box(
    "interior ceiling left",
    leftEdge + leftWidth / 2,
    4.12,
    0,
    leftWidth,
    0.12,
    depth - 0.35,
    materials.trim,
    g
  );

  // Right ceiling panel
  box(
    "interior ceiling right",
    stairX + holeWidth / 2 + rightWidth / 2,
    4.12,
    0,
    rightWidth,
    0.12,
    depth - 0.35,
    materials.trim,
    g
  );

  // Front ceiling panel
  box(
    "interior ceiling front",
    0,
    4.12,
    (frontZ + holeStartZ) / 2,
    width - 0.35,
    0.12,
    holeStartZ - frontZ,
    materials.trim,
    g
  );

  // Back ceiling panel
  box(
    "interior ceiling back",
    0,
    4.12,
    (holeEndZ + depth / 2) / 2,
    width - 0.35,
    0.12,
    depth / 2 - holeEndZ,
    materials.trim,
    g
  );
} else {
  box(
    "interior ceiling",
    0, 4.12, 0,
    width - 0.35, 0.12, depth - 0.35,
    materials.trim,
    g
  );
}
  // =========================================
  // SECOND FLOOR - ENTERABLE INTERIOR SHELL
  // =========================================

  if (type.floors === 2) {
    const upperFloorY = 4.3;
    const upperWallHeight = 3.9;
    const upperWallY = upperFloorY + upperWallHeight / 2;
    const upperThickness = 0.3;

       // =====================================
    // UPSTAIRS FLOOR WITH STAIR OPENING
    // =====================================
    const floorLeftWidth = stairX + width / 2 - 0.85;
    const floorRightWidth = width / 2 - stairX - 0.85;

    box(
      "upstairs floor left",
      -width / 2 + floorLeftWidth / 2,
      upperFloorY,
      0,
      floorLeftWidth,
      0.18,
      depth - 0.4,
      materials.sidewalk,
      g
    );

    box(
      "upstairs floor right",
      stairX + 0.85 + floorRightWidth / 2,
      upperFloorY,
      0,
      floorRightWidth,
      0.18,
      depth - 0.4,
      materials.sidewalk,
      g
    );
    // =====================================
    // REAL STAIRCASE
    // =====================================
    const stairStartZ = -2.8;
    const stairEndZ = 1.5;

    const stairLength = stairEndZ - stairStartZ;
    const stairHeight = upperFloorY;
    const stairCount = 12;

    const stepRun = stairLength / stairCount;
    const stepRise = stairHeight / stairCount;

    for (let i = 0; i < stairCount; i++) {
      const step = box(
        "stair step",
        stairX,
        (i + 0.5) * stepRise,
        stairStartZ + (i + 0.5) * stepRun,
        1.5,
        stepRise,
        stepRun + 0.04,
        materials.wood,
        g
      );

      step.castShadow = true;
      step.receiveShadow = true;
    }

    // Staircase side rails
    for (const side of [-1, 1]) {
      const rail = box(
        "stair railing",
        stairX + side * 0.82,
        upperFloorY / 2 + 0.8,
        (stairStartZ + stairEndZ) / 2,
        0.12,
        1.6,
        stairLength,
        materials.wood,
        g
      );

      rail.rotation.x = -Math.atan2(
        stairHeight,
        stairLength
      );
    }

    // Store stair information for movement and monster AI.
    stairHouses.push({
  x: x + stairX,
  startZ: z + stairStartZ,
  endZ: z + stairEndZ,
  height: stairHeight,
  width: 1.5,
  houseIndex: index,

  // House boundaries, used to locate the upstairs player
  houseX: x,
  houseZ: z,
  houseWidth: width,
  houseDepth: depth
});
    // Upper front wall
    box(
      "upstairs front wall",
      0, upperWallY, frontZ,
      width, upperWallHeight, upperThickness,
      wallMat,
      g
    );

    // Upper back wall
    box(
      "upstairs back wall",
      0, upperWallY, depth / 2,
      width, upperWallHeight, upperThickness,
      wallMat,
      g
    );

    // Upper side walls
    for (const side of [-1, 1]) {
      box(
        "upstairs side wall",
        side * width / 2,
        upperWallY,
        0,
        upperThickness,
        upperWallHeight,
        depth,
        wallMat,
        g
      );
    }

    // Upstairs window details
    for (const wx of [-width * 0.27, width * 0.27]) {
      box(
        "upstairs window",
        wx, 6.5, frontZ - 0.19,
        1.65, 1.35, 0.08,
        materials.glass,
        g
      );

      box(
        "upstairs window divider",
        wx, 6.5, frontZ - 0.25,
        0.06, 1.4, 0.04,
        materials.trim,
        g
      );

      box(
        "upstairs window sill",
        wx, 5.78, frontZ - 0.27,
        1.8, 0.12, 0.16,
        materials.trim,
        g
      );
    }

    // Bedroom furniture
    box(
      "upstairs bed frame",
      1.6, 4.75, 1.5,
      2.5, 0.45, 3.1,
      materials.wood,
      g
    );

    box(
      "upstairs mattress",
      1.6, 5.05, 1.5,
      2.4, 0.25, 3.0,
      mat(0xaaa49b),
      g
    );

    box(
      "upstairs pillow",
      1.6, 5.22, 2.55,
      1.4, 0.18, 0.65,
      mat(0xd0ccc2),
      g
    );

    // Bedside table
    box(
      "upstairs bedside table",
      -2.7, 4.85, 2.2,
      1.0, 0.85, 0.9,
      materials.wood,
      g
    );

    // Upper floor trim
    box(
      "upper floor trim",
      0, 4.28, 0,
      width + 0.15, 0.16, depth + 0.15,
      materials.trim,
      g
    );
  }

  // =========================================
  // ROOF
  // =========================================

  const totalHeight = type.floors === 2 ? 8.3 : 4.2;
  const roofHeight = type.name === "LUXURY" ? 2.8 : 2.5;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(width * 0.71, roofHeight, 4),
    materials.roof
  );

  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, totalHeight + roofHeight / 2, 0);
  roof.scale.set(1, 1, 0.78);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // =========================================
  // OPENABLE FRONT DOOR
  // =========================================

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorWidth / 2, 0, frontZ - 0.2);
  g.add(doorPivot);

  box(
    "front door",
    doorWidth / 2, 1.25, 0,
    doorWidth, 2.5, 0.12,
    materials.wood,
    doorPivot
  );

  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 8),
    mat(0xb99a60, 0.4, { metalness: 0.6 })
  );

  knob.position.set(doorWidth - 0.2, 1.2, -0.08);
  doorPivot.add(knob);

  const doorCollider = {
    x: x,
    z: z + frontZ - 0.2,
    sx: doorWidth / 2,
    sz: 0.16,
    active: true
  };

  colliders.push(doorCollider);

  let doorOpen = false;

const monsterHouse = {
  streetZ: z < -22 ? -22 : 25,

  street: new THREE.Vector3(
    0, 0, z < -22 ? -22 : 25
  ),

  crossStreet: new THREE.Vector3(
    x, 0, z < -22 ? -22 : 25
  ),

  outside: new THREE.Vector3(
    x, 0, z + frontZ - 2
  ),

  inside: new THREE.Vector3(
    x, 0, z + frontZ + 1.7
  ),

 center: new THREE.Vector3(
  x, 0, z + 0.5
),
  setDoor(open) {
    doorOpen = open;
    doorPivot.rotation.y = open ? -Math.PI / 2 : 0;
    doorCollider.active = !open;
  }
};

monsterHouses.push(monsterHouse);

  // =========================================
  // FRONT WINDOWS
  // =========================================

  const windowPositions = type.name === "LUXURY"
    ? [-3.8, 3.8]
    : [-3.1, 3.1];

  for (const wx of windowPositions) {
    box(
      "window",
      wx, 2.55, frontZ - 0.2,
      1.8, 1.25, 0.08,
      materials.glass,
      g
    );

    box(
      "window divider",
      wx, 2.55, frontZ - 0.26,
      0.06, 1.3, 0.04,
      materials.trim,
      g
    );

    box(
      "window sill",
      wx, 1.88, frontZ - 0.28,
      2, 0.12, 0.18,
      materials.trim,
      g
    );
  }

  // =========================================
  // BASEMENT WINDOWS
  // =========================================

  if (type.basement) {
    for (const wx of [-3.1, 3.1]) {
      box(
        "basement window",
        wx, 0.48, frontZ - 0.22,
        1.25, 0.55, 0.08,
        materials.glass,
        g
      );

      for (const side of [-1, 1]) {
        box(
          "basement window well",
          wx + side * 0.76,
          0.38,
          frontZ - 0.42,
          0.12, 0.75, 0.65,
          materials.trim,
          g
        );
      }

      box(
        "basement window well front",
        wx, 0.08, frontZ - 0.42,
        1.65, 0.12, 0.65,
        materials.trim,
        g
      );
    }
  }

  // =========================================
  // LIVING ROOM FURNITURE
  // =========================================

  // Sofa
  box(
    "living room sofa",
    0, 0.65, 2.5,
    3.2, 1.1, 1.1,
    mat(0x34343b),
    g
  );

  box(
    "sofa back",
    0, 1.15, 3.0,
    3.2, 1.0, 0.25,
    mat(0x292a30),
    g
  );

  addCollider(x, z + 2.5, 1.65, 0.6);

  // Coffee table
  box(
    "coffee table",
    0, 0.48, 0.65,
    1.8, 0.18, 0.9,
    materials.wood,
    g
  );

  addCollider(x, z + 0.65, 0.9, 0.45);

  // Kitchen counter
  box(
    "kitchen counter",
    width / 2 - 1.05,
    1.05,
    1.65,
    1.7, 1.1, 0.9,
    materials.trim,
    g
  );

  addCollider(
    x + width / 2 - 1.05,
    z + 1.65,
    0.85,
    0.5
  );

  // Kitchen cabinets
  box(
    "kitchen cabinets",
    width / 2 - 1.05,
    2.0,
    1.65,
    1.7, 0.65, 0.65,
    materials.wood,
    g
  );

    // Dining table
  // Two-story houses leave this area clear for the stairs.
  if (type.floors !== 2) {
    box(
      "dining table",
      -2.7, 0.85, 1.7,
      1.5, 0.15, 1.0,
      materials.wood,
      g
    );

    addCollider(x - 2.7, z + 1.7, 0.8, 0.55);
  }
  // =========================================
// HIDEABLE CLOSETS
// =========================================

function createCloset(localX, localZ) {
  const closet = new THREE.Group();
  closet.position.set(localX, 0, localZ);
  g.add(closet);

  const closetWood = mat(0x30251f, 0.92);
  const closetInside = mat(0x090a0b, 1);

  // Closet frame and dark interior
  box("closet back", 0, 1.4, 0.37,
    1.48, 2.8, 0.10, closetInside, closet);

  box("closet left side", -0.75, 1.4, 0,
    0.10, 2.8, 0.82, closetWood, closet);

  box("closet right side", 0.75, 1.4, 0,
    0.10, 2.8, 0.82, closetWood, closet);

  box("closet top", 0, 2.78, 0,
    1.58, 0.10, 0.88, closetWood, closet);

  box("closet base", 0, 0.06, 0,
    1.58, 0.12, 0.88, closetWood, closet);

  // Hinged doors
  const leftDoor = new THREE.Group();
  leftDoor.position.set(-0.74, 0, -0.43);
  closet.add(leftDoor);

  box("closet left door", 0.36, 1.4, 0,
    0.72, 2.72, 0.075, closetWood, leftDoor);

  const rightDoor = new THREE.Group();
  rightDoor.position.set(0.74, 0, -0.43);
  closet.add(rightDoor);

  box("closet right door", -0.36, 1.4, 0,
    0.72, 2.72, 0.075, closetWood, rightDoor);

  // Collision around the wardrobe
  addCollider(
    x + localX,
    z + localZ,
    0.82,
    0.46
  );

  const spot = {
    houseIndex: index,
    floor: 0,
    floorHeight: 0,

    approach: new THREE.Vector3(
      x + localX,
      0,
      z + localZ - 1.18
    ),

    inside: new THREE.Vector3(
      x + localX,
      1.48,
      z + localZ + 0.12
    ),

    exit: new THREE.Vector3(
      x + localX - 1.8,
      1.7,
      z + localZ - 1.18
    ),

    yaw: 0,

    setDoor(open) {
      leftDoor.rotation.y = open ? -1.05 : 0;
      rightDoor.rotation.y = open ? 1.05 : 0;
    }
  };

  hidingSpots.push(spot);

  interactables.push({
    position: new THREE.Vector3(
      spot.approach.x,
      1.2,
      spot.approach.z
    ),

    radius: 1.55,
    floor: 0,
    label: "Hide in closet",

    action: () => enterCloset(spot)
  });
}

// Add a closet to every house
createCloset(width / 2 - 1.2, -1.6);
  // =========================================
  // HOUSE LIGHTING + INTERACTIVE SWITCHES
  // =========================================

  function createHouseLight(
    floor,
    lightY,
    fixtureY,
    switchX,
    label
  ) {
    // Main warm ceiling light
    const houseLight = new THREE.PointLight(
  0xffd09a,
  3.5,
  22,
  1.3
);
    
    houseLight.position.set(0, lightY, 0.5);
    g.add(houseLight);

    // Ceiling fixture material
    const fixtureMaterial = new THREE.MeshStandardMaterial({
      color: 0x77716a,
      emissive: 0xffbd78,
      emissiveIntensity: 0.02,
      roughness: 0.5
    });

    // Visible ceiling fixture
    const fixture = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.09, 0.38),
      fixtureMaterial
    );

    fixture.position.set(0, fixtureY, 0.5);
    fixture.castShadow = true;
    g.add(fixture);

    // Wall switch plate
    const plateMaterial = new THREE.MeshStandardMaterial({
      color: 0x777777,
      roughness: 0.65
    });

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.3, 0.07),
      plateMaterial
    );

    plate.position.set(
      switchX,
      floor + 1.45,
      frontZ + 0.23
    );

    g.add(plate);

    // Switch button
    const switchMaterial = new THREE.MeshStandardMaterial({
      color: 0x333333,
      emissive: 0xffc58a,
      emissiveIntensity: 0
    });

    const switchButton = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.13, 0.055),
      switchMaterial
    );

    switchButton.position.set(
      switchX,
      floor + 1.45,
      frontZ + 0.28
    );

    g.add(switchButton);

    let isOn = false;

    // Register the E interaction
    interactables.push({
      position: new THREE.Vector3(
        x + switchX,
        floor + 1.45,
        z + frontZ + 0.85
      ),

      radius: 1.0,
      label: `Toggle ${label} lights`,

      action: () => {
        isOn = !isOn;

        houseLight.intensity = isOn ? 3.5 : 0;
        
        fixtureMaterial.emissiveIntensity =
          isOn ? 0.45 : 0.02;

        switchMaterial.emissiveIntensity =
          isOn ? 0.8 : 0;

        showMessage(
          `${label} lights ${isOn ? "ON" : "OFF"}.`
        );
      }
    });
  }

  // Downstairs lighting
  createHouseLight(
    0,
    3.35,
    3.98,
    1.1,
    "Downstairs"
  );

  // Upstairs lighting for two-story houses
  if (type.floors === 2) {
    createHouseLight(
      4.3,
      7.35,
      7.98,
      -1.1,
      "Upstairs"
    );
  }

  // =========================================
  // FRONT PORCH
  // =========================================

  const porchWidth = type.name === "LUXURY" ? 6.5 : 5.5;

  box(
    "porch",
    0, 0.18, frontZ - 0.7,
    porchWidth, 0.25, 2,
    materials.sidewalk,
    g
  );

  for (const px of [-porchWidth / 2 + 0.5, porchWidth / 2 - 0.5]) {
    box(
      "porch post",
      px, 1.4, frontZ - 1.4,
      0.16, 2.6, 0.16,
      materials.trim,
      g
    );
  }

  // =========================================
  // DOOR INTERACTION
  // =========================================

  const doorPoint = new THREE.Vector3(
    x,
    1.2,
    z + frontZ - 1.5
  );

  interactables.push({
    position: doorPoint,
    radius: 2.7,
    label: `Open HOUSE ${String(index + 1).padStart(2, "0")}`,

    action: () => {
  monsterHouse.setDoor(!doorOpen);

  showMessage(
    doorOpen
      ? "You quietly close the front door."
      : "The front door creaks open..."
  );
}
  });

  return g;
}

// ============================================
// CARS
// ============================================

function addCar(x, z, color) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);

  box("car body", 0, 0.75, 0, 3.4, 1.1, 5.8, mat(color), g);
  box("car cabin", 0, 1.55, -0.35, 2.7, 0.85, 2.8, materials.glass, g);

  for (const wx of [-1.55, 1.55]) {
    for (const wz of [-1.8, 1.8]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 0.28, 12),
        mat(0x101113)
      );

      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.48, wz);
      g.add(wheel);
    }
  }

  addCollider(x, z, 2, 3.1);
}

// ============================================
// NEIGHBORHOOD MAP
// ============================================

function buildWorld() {
  box("ground", 0, -0.3, 0, 150, 0.5, 150, materials.grass, scene, false);

  box("main road", 0, -0.02, 0, 18, 0.12, 130, materials.road, scene, false);

  box("cross road", 0, -0.01, -22, 118, 0.13, 12, materials.road, scene, false);
  box("cross road", 0, -0.01, 25, 118, 0.13, 12, materials.road, scene, false);

  for (let z = -60; z <= 60; z += 5) {
    box("lane dash", 0, 0.055, z, 0.18, 0.015, 2.3, mat(0xaaa99a), scene, false, false);
  }

  for (const x of [-15, 15]) {
    box("sidewalk", x, 0.02, 0, 3, 0.16, 125, materials.sidewalk, scene, false);
  }

  const plots = [
    [-29, -42], [-29, -7], [-29, 42],
    [29, -42], [29, -7], [29, 42],
    [-49, -42], [-49, -7], [-49, 42],
    [49, -42], [49, -7], [49, 42]
  ];

  plots.forEach(([x, z], i) => buildHouse(x, z, i));

  // CLUBHOUSE
  box("clubhouse", 0, 1.8, -48, 13, 3.6, 9, mat(0x77746a));
  box("clubhouse roof", 0, 4, -48, 14, 0.35, 10, materials.roof);
  box("clubhouse sign", 0, 2.8, -43.35, 5, 0.7, 0.12, mat(0x202a30));

  // SWIMMING POOL
  const pool = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.15, 7),
    new THREE.MeshStandardMaterial({
      color: 0x173b50,
      metalness: 0.2,
      roughness: 0.2
    })
  );

  pool.position.set(0, 0.02, -61);
  scene.add(pool);

  // COMMUNITY FENCE
  for (let x = -66; x <= 66; x += 3) {
    if (Math.abs(x) < 7) continue;

    box("perimeter fence", x, 1.25, 65, 0.12, 2.5, 0.12, materials.metal);
  }

  // GATE PILLARS
  for (const x of [-7, 7]) {
    box("gate pillar", x, 2.3, 65, 0.8, 4.6, 0.8, mat(0x55585b));
  }

  // GATE BARS
  for (let x = -6; x <= 6; x += 1.1) {
    box("gate bar", x, 1.8, 65, 0.12, 3.5, 0.12, materials.metal);
  }

  box("gate header", 0, 4.1, 65, 14.5, 0.35, 0.55, materials.metal);
  box("gate sign", 0, 4.65, 64.7, 6, 0.8, 0.18, mat(0x111719));

  const gateLight = new THREE.PointLight(
  0xffc985,
  3.2,
  9
);
  gateLight.position.set(0, 5.4, 63);
  scene.add(gateLight);

  interactables.push({
    position: new THREE.Vector3(0, 1.5, 61),
    radius: 3.3,
    label: "Use community gate keypad",
    action: openGatePanel
  });

  // TREES
  const treeLocations = [
    [-20, -58, 1.2],
    [20, -58, 1.1],
    [-20, 57, 1],
    [20, 57, 1],
    [-60, 0, 1.3],
    [60, 0, 1.3],
    [-4, -34, 0.8],
    [5, 35, 0.9],
    [-57, -25, 1],
    [57, 25, 1]
  ];

  treeLocations.forEach(([x, z, s]) => addTree(x, z, s));

  // STREETLIGHTS
  [
    [-12, -28],
    [12, -28],
    [-12, 28],
    [12, 28],
    [-12, 0],
    [12, 0]
  ].forEach(([x, z]) => addLamp(x, z));

  // PARKED CARS
  addCar(-21, 15, 0x353d45);
  addCar(21, -15, 0x4b4140);
}

buildWorld();

// ============================================
// THE CREATURE - UNCANNY MODEL V0.3
// ============================================

const monster = new THREE.Group();
scene.add(monster);
monster.position.set(0, 0, -32);

// Creature materials
const skin = new THREE.MeshStandardMaterial({
  color: 0xaaa9a0,
  roughness: 0.96
});

const skinShadow = new THREE.MeshStandardMaterial({
  color: 0x555650,
  roughness: 1
});

const dark = new THREE.MeshStandardMaterial({
  color: 0x010102,
  roughness: 0.18
});

const bodyMat = new THREE.MeshStandardMaterial({
  color: 0x090b0d,
  roughness: 1
});

const mouthMat = new THREE.MeshStandardMaterial({
  color: 0x000000,
  roughness: 1
});

function ellipsoid(parent, x, y, z, sx, sy, sz, material) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 20),
    material
  );

  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);

  return m;
}

// BODY
const torso = ellipsoid(
  monster, 0, 2.65, 0,
  0.38, 1.35, 0.29, bodyMat
);

// Narrow shoulders and neck
ellipsoid(
  monster, 0, 3.75, 0,
  0.17, 0.48, 0.17, bodyMat
);

// HEAD
const head = new THREE.Group();
head.position.set(0, 4.65, 0);
monster.add(head);

// Oversized, elongated pale head
ellipsoid(
  head, 0, 0, 0,
  0.57, 0.83, 0.48, skin
);

// Cheek structure
for (const side of [-1, 1]) {
  ellipsoid(
    head,
    side * 0.36,
    -0.23,
    -0.30,
    0.22,
    0.30,
    0.20,
    skinShadow
  );
}

// Deep eye sockets
for (const side of [-1, 1]) {
  ellipsoid(
    head,
    side * 0.245,
    0.16,
    -0.395,
    0.235,
    0.30,
    0.12,
    skinShadow
  );

  // Large black eyes
  ellipsoid(
    head,
    side * 0.245,
    0.16,
    -0.48,
    0.18,
    0.235,
    0.075,
    dark
  );
}

// Thin, uneven eyebrows
for (const side of [-1, 1]) {
  const brow = ellipsoid(
    head,
    side * 0.25,
    0.49,
    -0.42,
    0.22,
    0.065,
    0.08,
    skinShadow
  );

  brow.rotation.z = side * -0.12;
}

// Narrow nose
ellipsoid(
  head, 0, -0.17, -0.46,
  0.105, 0.24, 0.13, skin
);

// Unnaturally long dark mouth
ellipsoid(
  head, 0, -0.49, -0.405,
  0.245, 0.37, 0.12, mouthMat
);

// Subtle lower face
ellipsoid(
  head, 0, -0.79, -0.25,
  0.27, 0.12, 0.20, skinShadow
);

// ARMS
const monsterArms = [];

for (const side of [-1, 1]) {
  const arm = new THREE.Group();
  arm.position.set(side * 0.40, 3.55, 0);
  monster.add(arm);

  ellipsoid(
    arm, side * 0.04, -0.65, 0,
    0.15, 0.85, 0.15, bodyMat
  );

  ellipsoid(
    arm, side * 0.09, -1.45, -0.015,
    0.105, 0.12, 0.11, skin
  );

  // Long fingers
  for (let i = -1; i <= 1; i++) {
    ellipsoid(
      arm,
      side * 0.09 + i * 0.065,
      -1.67 - Math.abs(i) * 0.035,
      -0.04,
      0.035,
      0.17,
      0.045,
      skin
    );
  }

  monsterArms.push(arm);
}

// LEGS
const monsterLegs = [];

for (const side of [-1, 1]) {
  const leg = new THREE.Group();
  leg.position.set(side * 0.19, 1.45, 0);
  monster.add(leg);

  ellipsoid(
    leg, 0, -0.55, 0,
    0.13, 0.72, 0.14, bodyMat
  );

  ellipsoid(
    leg, 0, -1.15, -0.12,
    0.14, 0.15, 0.28, bodyMat
  );

  monsterLegs.push(leg);
}

// Overall proportions
// Smaller creature that can fit through house doorways
monster.scale.set(0.72, 0.62, 0.72);

// Animation state
let creatureAnimationTime = 0;
let creatureLastSeen = new THREE.Vector3(0, 0, -32);


// ============================================
// RANDOMIZED COLLECTIBLES
// ============================================

const gateCode = String(
  Math.floor(1000 + Math.random() * 9000)
);

function addPickup(type, label, x, z, color = 0xd4b56e) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.16, 0.25),
    mat(color, 0.45, {
      emissive: color,
      emissiveIntensity: 0.25
    })
  );

  m.position.set(x, 0.65, z);
  m.rotation.y = Math.random() * Math.PI;
  m.castShadow = true;
  scene.add(m);

  pickups.push({
    mesh: m,
    type,
    label,
    collected: false,
    home: new THREE.Vector3(x, 0.65, z)
  });
}

addPickup("gateKey", "Community gate key", -29, -39, 0xd2a84b);
addPickup("codeClue", "Handwritten code clue", 29, -4, 0xbac6c9);
addPickup("battery", "Flashlight battery", -49, 39, 0x78b5a0);
addPickup("note", "Torn note", 49, 39, 0xbac6c9);
// ============================================
// REALISTIC SURVIVAL FLASHLIGHT
// ============================================

const flashlight = new THREE.SpotLight(
  0xdce8ff,
  85,
  38,
  Math.PI / 8,
  0.55,
  1.6
);

flashlight.castShadow = true;
flashlight.shadow.mapSize.set(2048, 2048);
flashlight.shadow.bias = -0.0001;

scene.add(flashlight);
scene.add(flashlight.target);

// Very subtle light near the player's position
const ambientFlash = new THREE.PointLight(
  0xcbdcff,
  0.08,
  2
);

scene.add(ambientFlash);

// ============================================
// USER INTERFACE
// ============================================

const startScreen = document.querySelector("#start-screen");
const pauseScreen = document.querySelector("#pause-screen");
const endScreen = document.querySelector("#end-screen");
const codePanel = document.querySelector("#code-panel");

const promptEl = document.querySelector("#prompt");
const messageEl = document.querySelector("#message");
const batteryEl = document.querySelector("#battery");
const inventoryEl = document.querySelector("#inventory");
const objectiveEl = document.querySelector("#objective");
const codeInput = document.querySelector("#code-input");

function showMessage(text, duration = 3.2) {
  messageEl.textContent = text;
  messageEl.classList.add("show");
  messageTimer = duration;
}

function updateHUD() {
  batteryEl.innerHTML =
    `FLASHLIGHT <b>${Math.max(0, Math.round(battery))}%</b>`;

  inventoryEl.innerHTML =
    `INVENTORY <b>${inventory.length ? inventory.join(", ") : "Empty"}</b>`;

  objectiveEl.textContent = gateOpen
    ? "OBJECTIVE: Gate unlocked. Escape!"
    : `OBJECTIVE: Find the gate key ${hasGateKey ? "✓" : "·"} and access code ${discoveredCode ? "✓" : "·"}.`;
}

// ============================================
// GATE KEYPAD
// ============================================

function openGatePanel() {
  if (gateOpen) {
    showMessage("The gate is already open. Run through!");
    return;
  }

  codePanel.classList.remove("hidden");
  codeInput.value = "";

  document.querySelector("#code-feedback").textContent = "";

  document.exitPointerLock?.();
  codeInput.focus();
}

document.querySelector("#close-code").addEventListener("click", () => {
  codePanel.classList.add("hidden");

  if (gameStarted && !paused) {
    renderer.domElement.requestPointerLock();
  }
});

document.querySelector("#submit-code").addEventListener("click", () => {
  const entered = codeInput.value.trim();

  if (!hasGateKey) {
    document.querySelector("#code-feedback").textContent =
      "The keypad is offline. You need the gate key.";
    return;
  }

  if (!discoveredCode) {
    document.querySelector("#code-feedback").textContent =
      "You don't know the access code yet.";
    return;
  }

  if (entered === gateCode) {
    gateOpen = true;
    codePanel.classList.add("hidden");

    showMessage("ACCESS GRANTED. THE GATE IS OPEN!");

    scene.children
      .filter(o => o.name === "gate bar")
      .forEach(o => scene.remove(o));

    updateHUD();
    renderer.domElement.requestPointerLock();
  } else {
    document.querySelector("#code-feedback").textContent =
      "Incorrect code.";
  }
});

codeInput.addEventListener("keydown", e => {
  if (e.key === "Enter") {
    document.querySelector("#submit-code").click();
  }
});

// ============================================
// GAME START AND PAUSE
// ============================================

function startGame() {
  gameStarted = true;
  paused = false;

  startScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");

  renderer.domElement.requestPointerLock();
}

document.querySelector("#start-button")
  .addEventListener("click", startGame);

document.querySelector("#resume-button")
  .addEventListener("click", () => {
    paused = false;
    pauseScreen.classList.add("hidden");
    renderer.domElement.requestPointerLock();
  });

document.querySelector("#restart-button")
  .addEventListener("click", () => location.reload());

document.addEventListener("pointerlockchange", () => {
  if (
    !document.pointerLockElement &&
    gameStarted &&
    !gateOpen &&
    codePanel.classList.contains("hidden")
  ) {
    paused = true;
    pauseScreen.classList.remove("hidden");
  }
});

// ============================================
// INPUT CONTROLS
// ============================================

document.addEventListener("keydown", e => {
  keys[e.code] = true;

  if (
    e.code === "Escape" &&
    gameStarted &&
    !gateOpen &&
    codePanel.classList.contains("hidden")
  ) {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    } else {
      paused = false;
      pauseScreen.classList.add("hidden");
      renderer.domElement.requestPointerLock();
    }
  }

  if (e.code === "KeyF" && gameStarted && !paused) {
    flashlightOn = !flashlightOn;

    showMessage(
      flashlightOn ? "Flashlight on." : "Flashlight off."
    );
  }

  if (
    e.code === "KeyE" &&
    gameStarted &&
    !paused &&
    codePanel.classList.contains("hidden")
  ) {
    interact();
  }
});

document.addEventListener("keyup", e => {
  keys[e.code] = false;
});

document.addEventListener("mousemove", e => {
  if (!document.pointerLockElement || paused || isHiding) return;

  player.yaw -= e.movementX * 0.0022;
  player.pitch -= e.movementY * 0.0022;

  player.pitch = THREE.MathUtils.clamp(
    player.pitch, -1.35, 1.35
  );
});

// ============================================
// COLLISION DETECTION
// ============================================

function canMoveTo(x, z, floor = playerFloor) {
  if (x < -70 || x > 70 || z < -70 || z > 72) {
    return false;
  }

  if (!gateOpen && Math.abs(x) < 7 && z > 61) {
    return false;
  }

  for (const c of colliders) {
    if (c.active === false) continue;
    if ((c.floor ?? 0) !== floor) continue;

    const closestX = THREE.MathUtils.clamp(
      x, c.x - c.sx, c.x + c.sx
    );

    const closestZ = THREE.MathUtils.clamp(
      z, c.z - c.sz, c.z + c.sz
    );

    if (
      (x - closestX) ** 2 +
      (z - closestZ) ** 2 < 0.55 ** 2
    ) {
      return false;
    }
  }

  return true;
}
// ============================================
// MONSTER PATHFINDING ENGINE
// ============================================

const MONSTER_GRID = {
  minX: -70,
  minZ: -70,
  width: 141,
  height: 143
};

function monsterCanMoveTo(x, z) {
  if (x < -69.5 || x > 69.5 ||
      z < -69.5 || z > 71.5) {
    return false;
  }

  if (!gateOpen && Math.abs(x) < 7 && z > 61) {
    return false;
  }

  for (const c of colliders) {
    if (c.active === false) continue;

    const closestX = THREE.MathUtils.clamp(
      x, c.x - c.sx, c.x + c.sx
    );

    const closestZ = THREE.MathUtils.clamp(
      z, c.z - c.sz, c.z + c.sz
    );

    if (
      (x - closestX) ** 2 +
      (z - closestZ) ** 2 < 0.32 ** 2
    ) {
      return false;
    }
  }

  return true;
}

function monsterGridIndex(ix, iz) {
  return iz * MONSTER_GRID.width + ix;
}

function monsterGridPosition(index) {
  const ix = index % MONSTER_GRID.width;
  const iz = Math.floor(index / MONSTER_GRID.width);

  return {
    x: MONSTER_GRID.minX + ix,
    z: MONSTER_GRID.minZ + iz
  };
}

function monsterFindNearestCell(x, z) {
  const startX = THREE.MathUtils.clamp(
    Math.round(x - MONSTER_GRID.minX),
    0,
    MONSTER_GRID.width - 1
  );

  const startZ = THREE.MathUtils.clamp(
    Math.round(z - MONSTER_GRID.minZ),
    0,
    MONSTER_GRID.height - 1
  );

  for (let radius = 0; radius <= 7; radius++) {
    let best = null;
    let bestDistance = Infinity;

    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (
          Math.abs(dx) !== radius &&
          Math.abs(dz) !== radius
        ) continue;

        const ix = startX + dx;
        const iz = startZ + dz;

        if (
          ix < 0 || ix >= MONSTER_GRID.width ||
          iz < 0 || iz >= MONSTER_GRID.height
        ) continue;

        const p = monsterGridPosition(
          monsterGridIndex(ix, iz)
        );

        if (!monsterCanMoveTo(p.x, p.z)) continue;

        const distance =
          (p.x - x) ** 2 +
          (p.z - z) ** 2;

        if (distance < bestDistance) {
          bestDistance = distance;
          best = monsterGridIndex(ix, iz);
        }
      }
    }

    if (best !== null) return best;
  }

  return null;
}

function monsterFindPath(start, goal) {
  const startIndex = monsterFindNearestCell(
    start.x, start.z
  );

  const goalIndex = monsterFindNearestCell(
    goal.x, goal.z
  );

  if (startIndex === null || goalIndex === null) {
    return [];
  }

  if (startIndex === goalIndex) {
    const p = monsterGridPosition(goalIndex);
    return [new THREE.Vector3(p.x, 0, p.z)];
  }

  const total =
    MONSTER_GRID.width * MONSTER_GRID.height;

  const gScore = new Float32Array(total);
  const fScore = new Float32Array(total);
  const cameFrom = new Int32Array(total);
  const closed = new Uint8Array(total);

  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  function heuristic(a, b) {
    const pa = monsterGridPosition(a);
    const pb = monsterGridPosition(b);

    const dx = Math.abs(pa.x - pb.x);
    const dz = Math.abs(pa.z - pb.z);

    return Math.max(dx, dz) +
      (Math.SQRT2 - 1) * Math.min(dx, dz);
  }

  // Binary min-heap keeps pathfinding efficient.
  const open = [];

  function push(index, score) {
    const item = { index, score };
    open.push(item);

    let i = open.length - 1;

    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);

      if (open[parent].score <= item.score) break;

      open[i] = open[parent];
      i = parent;
    }

    open[i] = item;
  }

  function pop() {
    const first = open[0];
    const last = open.pop();

    if (open.length > 0) {
      let i = 0;

      while (true) {
        let child = i * 2 + 1;

        if (child >= open.length) break;

        if (
          child + 1 < open.length &&
          open[child + 1].score < open[child].score
        ) {
          child++;
        }

        if (open[child].score >= last.score) break;

        open[i] = open[child];
        i = child;
      }

      open[i] = last;
    }

    return first;
  }

  gScore[startIndex] = 0;
  fScore[startIndex] = heuristic(
    startIndex, goalIndex
  );

  push(startIndex, fScore[startIndex]);

  const directions = [
    [-1, -1], [0, -1], [1, -1],
    [-1,  0],          [1,  0],
    [-1,  1], [0,  1], [1,  1]
  ];

  let found = false;
  let safety = 0;

  while (open.length > 0 && safety < 30000) {
    safety++;

    const currentItem = pop();
    const current = currentItem.index;

    if (closed[current]) continue;

    if (
      currentItem.score >
      fScore[current] + 0.0001
    ) continue;

    if (current === goalIndex) {
      found = true;
      break;
    }

    closed[current] = 1;

    const currentPos = monsterGridPosition(current);

    for (const [dx, dz] of directions) {
      const nx = currentPos.x + dx;
      const nz = currentPos.z + dz;

      const ix = nx - MONSTER_GRID.minX;
      const iz = nz - MONSTER_GRID.minZ;

      if (
        ix < 0 || ix >= MONSTER_GRID.width ||
        iz < 0 || iz >= MONSTER_GRID.height
      ) continue;

      if (!monsterCanMoveTo(nx, nz)) continue;

      // Prevent diagonal movement through corners.
      if (dx !== 0 && dz !== 0) {
        if (
          !monsterCanMoveTo(
            currentPos.x + dx,
            currentPos.z
          ) ||
          !monsterCanMoveTo(
            currentPos.x,
            currentPos.z + dz
          )
        ) continue;
      }

      const next = monsterGridIndex(ix, iz);

      if (closed[next]) continue;

      const moveCost =
        dx !== 0 && dz !== 0
          ? Math.SQRT2
          : 1;

      const tentativeG =
        gScore[current] + moveCost;

      if (tentativeG >= gScore[next]) continue;

      cameFrom[next] = current;
      gScore[next] = tentativeG;

      fScore[next] =
        tentativeG + heuristic(next, goalIndex);

      push(next, fScore[next]);
    }
  }

  if (!found) return [];

  const path = [];
  let current = goalIndex;

  while (current !== startIndex && current !== -1) {
    const p = monsterGridPosition(current);

    path.push(
      new THREE.Vector3(p.x, 0, p.z)
    );

    current = cameFrom[current];
  }

  path.reverse();

  return path;
}

// ============================================
// CLOSET HIDING FUNCTIONS
// ============================================

function enterCloset(spot) {
  if (isHiding || !spot) return;

  isHiding = true;
  currentHidingSpot = spot;

  flashlightBeforeHiding = flashlightOn;
  flashlightOn = false;

  spot.setDoor(true);

  playerFloor = spot.floor;
  playerFloorHeight = spot.floorHeight;

  player.pos.copy(spot.inside);
  player.pos.y = 1.7;

  player.yaw = spot.yaw;
  player.pitch = 0;

  showMessage("You are hiding. Press E to leave.", 3);
}

function exitCloset(foundByMonster = false) {
  if (!isHiding || !currentHidingSpot) return;

  const spot = currentHidingSpot;

  spot.setDoor(false);

  isHiding = false;
  currentHidingSpot = null;

  player.pos.copy(spot.exit);
  player.pos.y = 1.7;

  player.yaw = spot.yaw;
  player.pitch = 0;

  flashlightOn = foundByMonster
    ? false
    : flashlightBeforeHiding;

  if (foundByMonster) {
    monsterAlert = 1;
    monsterState = "chase";
    creatureLastSeen.copy(player.pos);

    showMessage("IT FOUND YOU!", 3);
  } else {
    showMessage("You leave the closet.");
  }
}

function monsterSearchesCloset() {
  if (!monsterSearchSpot) return;

  monsterSearchSpot.setDoor(true);

  if (
    isHiding &&
    currentHidingSpot === monsterSearchSpot &&
    Math.random() < 0.58
  ) {
    exitCloset(true);
  } else {
    monsterSearchSpot.setDoor(false);
  }
}

// ============================================
// INTERACTION SYSTEM
// ============================================

function interact() {
  if (isHiding) {
  exitCloset(false);
  return;
}
  const p = new THREE.Vector3(
    player.pos.x, 0, player.pos.z
  );

  let nearest = null;
  let nearestD = 3.2;

  for (const item of interactables) {
    const d = p.distanceTo(
      new THREE.Vector3(
        item.position.x, 0, item.position.z
      )
    );

    if (d < item.radius && d < nearestD) {
      nearest = item;
      nearestD = d;
    }
  }

  for (const item of pickups) {
    if (item.collected) continue;

    const d = p.distanceTo(
      new THREE.Vector3(
        item.mesh.position.x, 0, item.mesh.position.z
      )
    );

    if (d < 2.3 && d < nearestD) {
      nearest = {
        label: `Pick up ${item.label}`,
        action: () => collect(item)
      };

      nearestD = d;
    }
  }

  if (nearest) {
    nearest.action();
  } else {
    showMessage("Nothing nearby to interact with.");
  }
}

// ============================================
// PICKUP COLLECTION
// ============================================

function collect(item) {
  item.collected = true;
  scene.remove(item.mesh);

  if (item.type === "gateKey") {
    hasGateKey = true;
    inventory.push("Gate key");
    showMessage("You found the community gate key.");
  }

  if (item.type === "codeClue") {
    discoveredCode = true;
    inventory.push("Code clue");

    showMessage(
      `The note reveals the gate code: ${gateCode}`
    );
  }

  if (item.type === "battery") {
    battery = Math.min(100, battery + 45);
    showMessage("Flashlight battery +45%.");
  }

  if (item.type === "note") {
    inventory.push("Torn note");

    showMessage(
      "The note reads: The gate is the only way out. Don't let it see you."
    );
  }

  updateHUD();
}

// ============================================
// MONSTER AI
// ============================================


function updateMonster(dt, time) {
  const distance = Math.hypot(
  monster.position.x - player.pos.x,
  monster.position.z - player.pos.z
);
  const playerMoving =
    keys.KeyW || keys.KeyA ||
    keys.KeyS || keys.KeyD;

  const sprinting =
    keys.ShiftLeft || keys.ShiftRight;

  // ========================================
  // CREATURE DETECTION
  // ========================================

  if (
  !isHiding &&
  distance < 27 &&
  (playerMoving || flashlightOn || sprinting)
) {
  monsterAlert = Math.min(
    1,
    monsterAlert + dt * (flashlightOn ? 0.55 : 0.35)
  );

  creatureLastSeen.copy(player.pos);
} else {
  monsterAlert = Math.max(
    0,
    monsterAlert - dt * (isHiding ? 0.22 : 0.12)
  );
}

  // ========================================
  // AI STATES
  // ========================================

  if (
  !isHiding &&
  (distance < 13.5 || monsterAlert > 0.82)
) {
  monsterState = "chase";
} else if (
  monsterAlert > 0.22 ||
  (!isHiding && distance < 25)
) {
  monsterState = "investigate";
} else {
  monsterState = "patrol";
}

 // ========================================
// SMART NEIGHBORHOOD SEARCH AI
// ========================================

if (monsterState === "chase") {
  monsterTarget.copy(player.pos);
  monsterTarget.y = 0;
}

else if (monsterState === "investigate") {
  monsterTarget.copy(creatureLastSeen);
  monsterTarget.y = 0;
}

else {
 
// Select a new house when the previous search is complete.
if (!monsterHouseTarget && monsterHouses.length > 0) {
  let nextIndex;

  do {
    nextIndex = Math.floor(
      Math.random() * monsterHouses.length
    );
  } while (
    nextIndex === monsterPreviousHouse &&
    monsterHouses.length > 1
  );

  monsterPreviousHouse = nextIndex;

  monsterHouseTarget = monsterHouses[nextIndex];

  // Select a closet belonging to this house.
  monsterSearchSpot = hidingSpots.find(
    spot => spot.houseIndex === nextIndex
  ) || null;

  monsterHousePhase = 0;
  monsterHouseWait = 0;
}

  if (monsterHouseTarget) {
    const h = monsterHouseTarget;

    // 0: Find the street.
    // 1: Walk along the street toward the property.
    // 2: Approach the front door.
    // 3: Enter the house.
    // 4: Search the interior.
    // 5: Wait and listen.
    // 6: Leave the house.

    const closetApproach =
  monsterSearchSpot?.approach || h.center;

const searchPoints = [
  h.street,
  h.crossStreet,
  h.outside,
  h.inside,
  closetApproach,
  closetApproach,
  h.outside
];
    if (monsterHousePhase === 5 && !monsterSprinting) {
  monsterHouseWait -= dt;

  if (monsterHouseWait <= 0) {
    monsterSearchesCloset();
    monsterHousePhase = 6;
  }
}

    monsterTarget.copy(
      searchPoints[monsterHousePhase]
    );
  }
}
  // ========================================
// RANDOM NEIGHBORHOOD SPRINTS
// ========================================

if (monsterState === "patrol") {
  if (monsterSprinting) {
    monsterSprintTimer -= dt;

    const sprintDistance = monsterSprintTarget
      ? Math.hypot(
          monsterSprintTarget.x - monster.position.x,
          monsterSprintTarget.z - monster.position.z
        )
      : 0;

    if (
      monsterSprintTimer <= 0 ||
      sprintDistance < 1.4
    ) {
      monsterSprinting = false;
      monsterSprintTarget = null;
      monsterSprintCooldown = 7 + Math.random() * 10;
    } else if (monsterSprintTarget) {
      monsterTarget.copy(monsterSprintTarget);
    }
  } else {
    monsterSprintCooldown -= dt;

    if (
      monsterSprintCooldown <= 0 &&
      !monsterClimbingStairs
    ) {
      let candidate = null;

      for (let attempt = 0; attempt < 24; attempt++) {
        const rx = -56 + Math.random() * 112;
        const rz = -56 + Math.random() * 112;

        if (monsterCanMoveTo(rx, rz)) {
          candidate = new THREE.Vector3(rx, 0, rz);
          break;
        }
      }

      if (candidate) {
        monsterSprinting = true;
        monsterSprintTarget = candidate;
        monsterSprintTimer = 3.5 + Math.random() * 3.5;

        monsterTarget.copy(candidate);

        showMessage(
          "You hear something sprinting through the neighborhood...",
          2.2
        );
      } else {
        monsterSprintCooldown = 3;
      }
    }
  }
} else {
  monsterSprinting = false;
  monsterSprintTarget = null;
  monsterSprintTimer = 0;
  monsterSprintCooldown = Math.max(
    monsterSprintCooldown,
    4
  );
}
    // ========================================
  // FIND THE PLAYER'S UPSTAIRS STAIRCASE
  // ========================================

  if (
    playerFloor === 1 &&
    monsterState !== "patrol"
  ) {
    const playerStair = stairHouses.find(stair => {
      const insideHouse =
        Math.abs(player.pos.x - stair.houseX) <
          stair.houseWidth / 2 - 0.6 &&
        Math.abs(player.pos.z - stair.houseZ) <
          stair.houseDepth / 2 - 0.6;

      return insideHouse;
    });

    if (playerStair) {
      if (monsterFloor === 0 && !monsterClimbingStairs) {
        monsterStairTarget = playerStair;

        // Open the correct house door.
        const house = monsterHouses[playerStair.houseIndex];

        if (house) house.setDoor(true);

        // Head for the bottom of the staircase.
        monsterTarget.set(
          playerStair.x,
          0,
          playerStair.startZ
        );
      } else if (monsterFloor === 1) {
        // The monster has reached the upstairs floor.
        monsterTarget.copy(player.pos);
        monsterTarget.y = 0;
      }
    }
  }
  // ========================================
  // MOVEMENT
  // ========================================

  // ========================================
// PATHFINDING MOVEMENT
// ========================================
// ========================================
// PATHFINDING + STAIR CLIMBING
// ========================================

const distanceToTarget = Math.hypot(
  monsterTarget.x - monster.position.x,
  monsterTarget.z - monster.position.z
);

// Advance the house-search routine.
if (
  monsterState === "patrol" &&
  !monsterSprinting &&
  monsterHouseTarget &&
  distanceToTarget < 0.85
) {
  const h = monsterHouseTarget;

  if (monsterHousePhase === 2) {
    h.setDoor(true);
    monsterHousePhase = 3;
  }
  else if (monsterHousePhase === 3) {
    monsterHousePhase = 4;
  }
  else if (monsterHousePhase === 4) {
  if (monsterSearchSpot) {
    monsterSearchSpot.setDoor(true);
  }

  monsterHouseWait = 1.8 + Math.random() * 2.2;
  monsterHousePhase = 5;
}
  else if (monsterHousePhase === 6) {
  h.setDoor(false);

  if (monsterSearchSpot) {
    monsterSearchSpot.setDoor(false);
  }

  monsterHouseTarget = null;
  monsterSearchSpot = null;
  monsterHousePhase = 0;
}
  else {
    monsterHousePhase++;
  }
}

const speed =
  monsterState === "chase" ? 6.4 :
  monsterState === "investigate" ? 3.0 :
  monsterSprinting ? 5.6 :
  1.5;

// Start climbing when the monster reaches the bottom.
if (
  monsterFloor === 0 &&
  monsterStairTarget &&
  !monsterClimbingStairs
) {
  const stair = monsterStairTarget;

  const bottomDistance = Math.hypot(
    stair.x - monster.position.x,
    stair.startZ - monster.position.z
  );

  if (bottomDistance < 1.25) {
    monsterClimbingStairs = true;
    monsterStairProgress = 0;

    monsterPath = [];
    monsterPathIndex = 0;
  }
}

let len = 0;
let dx = 0;
let dz = 0;
let climbingThisFrame = monsterClimbingStairs;

// ========================================
// CLIMB THE STAIRCASE
// ========================================

if (monsterClimbingStairs && monsterStairTarget) {
  const stair = monsterStairTarget;

  monsterStairProgress = Math.min(
    1,
    monsterStairProgress +
      (speed * dt) /
      (stair.endZ - stair.startZ)
  );

  const progress = monsterStairProgress;

  monster.position.x = stair.x;

  monster.position.z = THREE.MathUtils.lerp(
    stair.startZ,
    stair.endZ,
    progress
  );

  monsterFloorHeight = progress * stair.height;
  monster.position.y = monsterFloorHeight;

  len = 1;

  if (progress >= 1) {
    monsterClimbingStairs = false;
    monsterFloor = 1;
    monsterFloorHeight = stair.height;

    monster.position.set(
      stair.x,
      stair.height,
      stair.endZ
    );

    monsterPath = [];
    monsterPathIndex = 0;
    monsterPathTimer = 0;

    showMessage("You hear something moving upstairs...", 3);

    monsterStairTarget = null;
  }
}

// ========================================
// NORMAL PATHFINDING
// ========================================

if (!climbingThisFrame) {
  monsterPathTimer -= dt;

  const goalMoved =
    monsterPathGoal.distanceTo(monsterTarget) > 1.5;

  const pathFinished =
    monsterPathIndex >= monsterPath.length;

  if (
    goalMoved ||
    monsterPathTimer <= 0 ||
    pathFinished
  ) {
    monsterPath = monsterFindPath(
      monster.position,
      monsterTarget
    );

    monsterPathIndex = 0;
    monsterPathGoal.copy(monsterTarget);

    monsterPathTimer =
      monsterState === "chase" ? 0.35 : 0.7;
  }

  // Skip waypoints already reached.
  while (monsterPathIndex < monsterPath.length) {
    const waypoint = monsterPath[monsterPathIndex];

    const waypointDistance = Math.hypot(
      waypoint.x - monster.position.x,
      waypoint.z - monster.position.z
    );

    if (waypointDistance > 0.45) break;

    monsterPathIndex++;
  }

  // Follow the current waypoint.
  if (monsterPathIndex < monsterPath.length) {
    const waypoint = monsterPath[monsterPathIndex];

    dx = waypoint.x - monster.position.x;
dz = waypoint.z - monster.position.z;
    len = Math.hypot(dx, dz);

    if (len > 0.001) {
      const moveX = dx / len * speed * dt;
      const moveZ = dz / len * speed * dt;

      const nextX = monster.position.x + moveX;
      const nextZ = monster.position.z + moveZ;

      if (monsterCanMoveTo(nextX, nextZ)) {
        monster.position.x = nextX;
        monster.position.z = nextZ;
      } else {
        monsterPathTimer = 0;
      }
    }
  }
}
  // ========================================
  // UNNATURAL LOOKING MOVEMENT
  // ========================================

  const moving = len > 0.3;

  let desiredYaw = monster.rotation.y;

  if (moving) {
    // Creature faces its direction of travel.
    desiredYaw = Math.atan2(-dx, -dz);
  }

  // It occasionally turns its face toward the player.
  if (distance < 20) {
    desiredYaw = Math.atan2(
      -(player.pos.x - monster.position.x),
      -(player.pos.z - monster.position.z)
    );
  }

  const angleDifference = Math.atan2(
    Math.sin(desiredYaw - monster.rotation.y),
    Math.cos(desiredYaw - monster.rotation.y)
  );

  monster.rotation.y +=
    angleDifference * Math.min(1, dt * 2.5);

  // ========================================
  // ANIMATION
  // ========================================

  const t = time * 0.001;

  creatureAnimationTime += dt;

  const chaseAmount =
    monsterState === "chase" ? 1 : 0;

  const walkAmount = moving ? 1 : 0;

  // Slight unnatural floating motion
 monster.position.y =
  monsterFloorHeight +
  Math.sin(t * 2.1) * 0.035;

  // Torso leans forward during pursuit
  torso.rotation.x =
    THREE.MathUtils.lerp(
      0,
      -0.16,
      chaseAmount
    ) + Math.sin(t * 1.3) * 0.025;

  // Arms swing strangely
  monsterArms.forEach((arm, i) => {
    const side = i === 0 ? -1 : 1;

    arm.rotation.x =
      Math.sin(t * 2.1 + side) *
      0.12 * walkAmount;

    arm.rotation.z =
      side * -0.08 +
      Math.sin(t * 1.7 + side) * 0.06;
  });

  // Long legs move slowly
  monsterLegs.forEach((leg, i) => {
    const side = i === 0 ? -1 : 1;

    leg.rotation.x =
      Math.sin(t * 2.0 + side) *
      0.32 * walkAmount;
  });

  // Head movements: slow tilts and little twitches
  head.rotation.z =
    Math.sin(t * 0.65) * 0.10;

  head.rotation.x =
    Math.sin(t * 1.1) * 0.035;

  head.rotation.y =
    Math.sin(t * 0.45) * 0.09;

  // Occasional sharp head twitch
  const twitch =
    Math.sin(t * 7.3) *
    Math.sin(t * 2.1);

  head.rotation.z += twitch * 0.025;

  // ========================================
  // PLAYER CONTACT
  // ========================================

  if (
    distance < 1.45 &&
    time - lastMonsterMessage > 2200
  ) {
    lastMonsterMessage = time;

    showMessage("IT FOUND YOU. RUN!", 2.5);

    player.pos.set(0, 1.7, 23);
    player.yaw = 0;
    player.pitch = 0;

    monster.position.set(0, 0, -32);
    monsterFloor = 0;
monsterClimbingStairs = false;
monsterStairTarget = null;
monsterStairProgress = 0;
monsterFloorHeight = 0;
    monsterAlert = 0;
    monsterState = "patrol";
  }
}
// ============================================
// MAIN GAME UPDATE
// ============================================

function update(dt, time) {
  if (
    !gameStarted ||
    paused ||
    !document.pointerLockElement
  ) return;
  // ========================================
// HIDDEN PLAYER UPDATE
// ========================================

if (isHiding && currentHidingSpot) {
  player.pos.copy(currentHidingSpot.inside);

  camera.position.copy(player.pos);
  camera.rotation.set(0, currentHidingSpot.yaw, 0);

  flashlight.visible = false;
  ambientFlash.visible = false;

  // The monster continues searching while you hide.
  updateMonster(dt, time);

  promptEl.textContent = "[E] Leave closet";

  if (messageTimer > 0) {
    messageTimer -= dt;

    if (messageTimer <= 0) {
      messageEl.classList.remove("show");
    }
  }

  updateHUD();
  return;
}

  const forward = new THREE.Vector3(
    -Math.sin(player.yaw),
    0,
    -Math.cos(player.yaw)
  );

  const right = new THREE.Vector3(
    Math.cos(player.yaw),
    0,
    -Math.sin(player.yaw)
  );

  let move = new THREE.Vector3();

  if (keys.KeyW) move.add(forward);
  if (keys.KeyS) move.sub(forward);
  if (keys.KeyD) move.add(right);
  if (keys.KeyA) move.sub(right);

  if (move.lengthSq() > 0) {
    move.normalize();
  }

  const crouch =
    !!keys.ControlLeft || !!keys.ControlRight;

  const sprint =
    !!keys.ShiftLeft || !!keys.ShiftRight;

  const speed = crouch
    ? 2.25
    : sprint
      ? 7.2
      : player.speed;

  const nx = player.pos.x + move.x * speed * dt;
  const nz = player.pos.z + move.z * speed * dt;

  if (canMoveTo(nx, player.pos.z)) {
    player.pos.x = nx;
  }

  if (canMoveTo(player.pos.x, nz)) {
    player.pos.z = nz;
  }

  // =====================================
  // FLOOR AND STAIR MOVEMENT
  // =====================================

  playerFloorHeight = 0;

  let onStairs = false;

  for (const stair of stairHouses) {
    const insideStairWidth =
      Math.abs(player.pos.x - stair.x) < stair.width / 2;

    const insideStairLength =
      player.pos.z >= stair.startZ &&
      player.pos.z <= stair.endZ;

    if (insideStairWidth && insideStairLength) {
      onStairs = true;

      const progress = THREE.MathUtils.clamp(
        (player.pos.z - stair.startZ) /
        (stair.endZ - stair.startZ),
        0,
        1
      );

      playerFloorHeight = progress * stair.height;
      playerFloor = progress >= 0.92 ? 1 : 0;

      break;
    }
  }

  if (!onStairs) {
    // Determine whether the player is upstairs
    // in one of the two-story houses.
    let foundUpperFloor = false;

    for (const stair of stairHouses) {
      const insideHouse =
        Math.abs(player.pos.x - stair.x) < 5.2 &&
        player.pos.z > stair.startZ - 0.8 &&
        player.pos.z < stair.endZ + 3.2;

      if (insideHouse && playerFloor === 1) {
        foundUpperFloor = true;
        playerFloorHeight = stair.height;
        break;
      }
    }

    if (!foundUpperFloor) {
      playerFloor = 0;
      playerFloorHeight = 0;
    }
  }

  player.pos.y =
    playerFloorHeight + (crouch ? 1.05 : 1.7);

  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0);

  // FLASHLIGHT FOLLOWS CAMERA
  flashlight.position.copy(camera.position);

  const direction = new THREE.Vector3(0, 0, -1)
    .applyEuler(camera.rotation);

  flashlight.target.position
    .copy(camera.position)
    .add(direction.multiplyScalar(12));

  flashlight.visible = flashlightOn && battery > 0;

  ambientFlash.position.copy(camera.position);
  ambientFlash.visible = flashlightOn && battery > 0;

  if (flashlightOn && battery > 0) {
    battery = Math.max(0, battery - dt * 0.18);
  }

  if (battery <= 0) {
    flashlightOn = false;
  }

  // UPDATE MONSTER
  updateMonster(dt, time);

  // INTERACTION PROMPT
  let nearestLabel = "";
  const here = new THREE.Vector3(
    player.pos.x, 0, player.pos.z
  );

  let nearest = 3.1;

  for (const item of interactables) {
    const d = here.distanceTo(
      new THREE.Vector3(
        item.position.x, 0, item.position.z
      )
    );

    if (d < item.radius && d < nearest) {
      nearest = d;
      nearestLabel = item.label;
    }
  }

  // PICKUPS
  for (const item of pickups) {
    if (item.collected) continue;

    const d = here.distanceTo(
      new THREE.Vector3(
        item.mesh.position.x, 0, item.mesh.position.z
      )
    );

    if (d < 2.3 && d < nearest) {
      nearest = d;
      nearestLabel = `Pick up ${item.label}`;
    }

    item.mesh.rotation.y += dt * 0.7;

    item.mesh.position.y =
      0.65 + Math.sin(time * 0.002 + item.home.x) * 0.08;
  }

  promptEl.textContent = nearestLabel
    ? `[E] ${nearestLabel}`
    : "";

  // MESSAGE TIMER
  if (messageTimer > 0) {
    messageTimer -= dt;

    if (messageTimer <= 0) {
      messageEl.classList.remove("show");
    }
  }

  updateHUD();

  // ESCAPE
  if (gateOpen && player.pos.z > 68) {
    endScreen.classList.remove("hidden");
    document.exitPointerLock();
  }
}

// ============================================
// GAME LOOP
// ============================================

const clock = new THREE.Clock();

function animate(time) {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);

  update(dt, time);

  renderer.render(scene, camera);
}

animate(0);

// ============================================
// WINDOW RESIZE
// ============================================

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(innerWidth, innerHeight);
});

showMessage(
  "Find the gate key and the hidden access code.",
  5
);
