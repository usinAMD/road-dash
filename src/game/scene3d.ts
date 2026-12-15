import * as THREE from 'three';
import {
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_TOP,
  LANE_WIDTH,
  LOW_BARRIER_H,
  TRACK_HALF_WIDTH,
  TRAIN_HALF_W,
  TRAIN_HEIGHT,
  VISIBLE_Z,
} from './constants';
import {
  createBeamMaterial,
  createShieldMaterial,
  createSkyDomeMaterial,
} from './shaders';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import type { Obstacle, PowerUpItem, WorldState } from './types';

interface RunnerRig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  hoverboard: THREE.Group;
  jetpack: THREE.Group;
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.ShaderMaterial;
  shadow: THREE.Mesh;
}

interface TrafficStreak {
  mesh: THREE.Mesh;
  speed: number;
  z: number;
}

export class RoadDashScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private beamMat: THREE.ShaderMaterial;
  private textures: ProceduralTextures;
  private runner: RunnerRig;
  private runnerLight: THREE.PointLight;
  private sunLight: THREE.DirectionalLight;

  private obstacleMeshes = new Map<number, THREE.Group>();
  private coinMeshes = new Map<number, THREE.Group>();
  private powerUpMeshes = new Map<number, THREE.Group>();
  private particleMeshes: THREE.Mesh[] = [];
  private lampPosts: THREE.Group[] = [];
  private buildings: THREE.Mesh[] = [];
  private trafficStreaks: TrafficStreak[] = [];

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private coinCoreGeo: THREE.CylinderGeometry;
  private coinRimGeo: THREE.TorusGeometry;
  private coinEmblemGeo: THREE.OctahedronGeometry;
  private coinMat: THREE.MeshStandardMaterial;
  private coinRimMat: THREE.MeshStandardMaterial;
  private particleGeo: THREE.BoxGeometry;

  private camCurrentPos = new THREE.Vector3(0, 3.5, 6.2);
  private camCurrentLook = new THREE.Vector3(0, 1.35, -24);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#151d2e', 0.0072);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 290);
    this.textures = createProceduralTextures();

    // Custom GLSL Atmospheric Sky Dome
    const skyGeo = new THREE.SphereGeometry(235, 32, 20);
    this.skyMat = createSkyDomeMaterial();
    const skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(skyDome);
    this.sharedGeos.push(skyGeo);
    this.sharedMats.push(this.skyMat);

    this.beamMat = createBeamMaterial();
    this.sharedMats.push(this.beamMat);

    // Three-point + bounce lighting
    const hemi = new THREE.HemisphereLight('#9bb8e8', '#1c212c', 0.95);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight('#ffd9b3', 2.2);
    this.sunLight.position.set(16, 30, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 150;
    this.sunLight.shadow.camera.left = -24;
    this.sunLight.shadow.camera.right = 24;
    this.sunLight.shadow.camera.top = 70;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.85);
    rimLight.position.set(-16, 12, -28);
    this.scene.add(rimLight);

    this.runnerLight = new THREE.PointLight('#38bdf8', 1.4, 14, 1.5);
    this.runnerLight.position.set(0, 2.2, 1.2);
    this.scene.add(this.runnerLight);

    this.buildExpressway();
    this.buildSceneryPools();
    this.runner = this.buildRunner();

    // Detailed multi-part beveled Coin geometries
    this.coinCoreGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20);
    this.coinCoreGeo.rotateX(Math.PI / 2);
    this.coinRimGeo = new THREE.TorusGeometry(0.4, 0.055, 8, 20);
    this.coinEmblemGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.coinEmblemGeo.scale(1, 1, 0.45);

    this.coinMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#b45309',
      emissiveIntensity: 0.42,
      metalness: 0.94,
      roughness: 0.16,
    });
    this.coinRimMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#d97706',
      emissiveIntensity: 0.35,
      metalness: 0.96,
      roughness: 0.12,
    });
    this.particleGeo = new THREE.BoxGeometry(1, 1, 1);
  }

  private buildExpressway(): void {
    const roadW = TRACK_HALF_WIDTH * 2;
    const roadGeo = new THREE.PlaneGeometry(roadW, 250);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltMap,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.4,
      metalness: 0.25,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.position.set(0, 0, -98);
    road.receiveShadow = true;
    this.scene.add(road);
    this.sharedGeos.push(roadGeo);
    this.sharedMats.push(roadMat);

    // Recessed metro rail guides subtly embedded in each lane
    const railGeo = new THREE.BoxGeometry(0.08, 0.025, 250);
    const railMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      metalness: 0.85,
      roughness: 0.25,
    });
    for (const lane of [-1, 0, 1]) {
      for (const ro of [-0.72, 0.72]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(lane * LANE_WIDTH + ro, 0.012, -98);
        rail.receiveShadow = true;
        this.scene.add(rail);
      }
    }

    const groundGeo = new THREE.PlaneGeometry(260, 250);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#0e121b',
      roughness: 0.92,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(0, -0.05, -98);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const curbGeo = new THREE.BoxGeometry(0.5, 0.3, 250);
    const curbMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.85 });
    const guardGeo = new THREE.BoxGeometry(0.12, 0.24, 250);
    const guardMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.35,
      metalness: 0.82,
    });

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * (TRACK_HALF_WIDTH + 0.24), 0.12, -98);
      curb.receiveShadow = true;
      this.scene.add(curb);

      const guard = new THREE.Mesh(guardGeo, guardMat);
      guard.position.set(side * (TRACK_HALF_WIDTH + 0.38), 0.64, -98);
      this.scene.add(guard);
    }

    this.sharedGeos.push(railGeo, groundGeo, curbGeo, guardGeo);
    this.sharedMats.push(railMat, groundMat, curbMat, guardMat);
  }

  private buildSceneryPools(): void {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.8, 8);
    const armGeo = new THREE.BoxGeometry(1.75, 0.09, 0.1);
    const lampGeo = new THREE.BoxGeometry(0.45, 0.08, 0.22);
    const poolGeo = new THREE.PlaneGeometry(5.6, 5.6);
    poolGeo.rotateX(-Math.PI / 2);

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      metalness: 0.78,
      roughness: 0.32,
    });
    const ledMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
    const poolMat = new THREE.MeshBasicMaterial({
      map: this.textures.lightPoolMap,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();

      const pole = new THREE.Mesh(poleGeo, metalMat);
      pole.position.y = 2.9;
      pole.castShadow = true;
      g.add(pole);

      const arm = new THREE.Mesh(armGeo, metalMat);
      arm.position.set(-side * 0.82, 5.75, 0);
      g.add(arm);

      const lamp = new THREE.Mesh(lampGeo, ledMat);
      lamp.position.set(-side * 1.48, 5.68, 0);
      g.add(lamp);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(-side * 1.65, 0.025, 0);
      g.add(pool);

      g.position.set(side * (TRACK_HALF_WIDTH + 0.75), 0, 0);
      this.scene.add(g);
      this.lampPosts.push(g);
    }

    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      map: this.textures.buildingMap,
      roughness: 0.42,
      metalness: 0.35,
    });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 10 + (i % 3) * 3.5;
      const d = 14 + (i % 4) * 3;
      const h = 24 + ((i * 7) % 5) * 8;
      const m = new THREE.Mesh(bGeo, bMat);
      m.scale.set(w, h, d);
      m.position.set(side * (TRACK_HALF_WIDTH + 14 + (i % 3) * 4), h * 0.5 - 0.1, -i * 11);
      this.scene.add(m);
      this.buildings.push(m);
    }

    const streakGeo = new THREE.BoxGeometry(0.32, 0.14, 2.8);
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const oncoming = side === -1;
      const sMat = new THREE.MeshBasicMaterial({
        color: oncoming ? '#fef08a' : '#ef4444',
      });
      const mesh = new THREE.Mesh(streakGeo, sMat);
      const z = -Math.random() * 160;
      mesh.position.set(side * (TRACK_HALF_WIDTH + 4.8 + (i % 2) * 1.6), 0.55, z);
      this.scene.add(mesh);
      this.trafficStreaks.push({
        mesh,
        speed: oncoming ? 34 + (i % 3) * 6 : -22 - (i % 3) * 5,
        z,
      });
      this.sharedMats.push(sMat);
    }

    this.sharedGeos.push(poleGeo, armGeo, lampGeo, poolGeo, bGeo, streakGeo);
    this.sharedMats.push(metalMat, ledMat, poolMat, bMat);
  }

  private buildRunner(): RunnerRig {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const torso = new THREE.Group();
    root.add(body);
    body.add(torso);

    const jacketMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.44,
      metalness: 0.28,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      roughness: 0.32,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.68,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.45,
    });
    const soleMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d8a482',
      roughness: 0.58,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#e11d48',
      roughness: 0.48,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.95,
      roughness: 0.1,
    });

    // Sculpted Torso + Hoodie Collar + Backpack
    const chestGeo = new THREE.CapsuleGeometry(0.22, 0.34, 6, 12);
    const chest = new THREE.Mesh(chestGeo, jacketMat);
    chest.scale.set(1.1, 1, 0.78);
    chest.position.y = 1.05;
    chest.castShadow = true;
    torso.add(chest);

    const packGeo = new THREE.BoxGeometry(0.32, 0.4, 0.15);
    const pack = new THREE.Mesh(packGeo, accentMat);
    pack.position.set(0, 1.08, 0.17);
    pack.castShadow = true;
    torso.add(pack);

    // Sculpted Head + Cap + Brim + Visor
    const headGeo = new THREE.SphereGeometry(0.17, 14, 12);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.54;
    head.castShadow = true;
    torso.add(head);

    const capGeo = new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 1.56;
    torso.add(cap);

    const brimGeo = new THREE.BoxGeometry(0.24, 0.03, 0.16);
    const brim = new THREE.Mesh(brimGeo, capMat);
    brim.position.set(0, 1.59, 0.15);
    torso.add(brim);

    const visorGeo = new THREE.BoxGeometry(0.26, 0.075, 0.08);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.53, -0.14);
    torso.add(visor);

    // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Sneaker)
    const thighGeo = new THREE.CapsuleGeometry(0.085, 0.24, 4, 8);
    thighGeo.translate(0, -0.18, 0);
    const shinGeo = new THREE.CapsuleGeometry(0.072, 0.24, 4, 8);
    shinGeo.translate(0, -0.18, 0);
    const shoeGeo = new THREE.BoxGeometry(0.15, 0.1, 0.28);
    const soleGeo = new THREE.BoxGeometry(0.16, 0.03, 0.29);

    const makeLeg = (sx: number) => {
      const hip = new THREE.Group();
      hip.position.set(sx, 0.78, 0);
      const thigh = new THREE.Mesh(thighGeo, pantsMat);
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.36, 0);
      hip.add(knee);

      const shin = new THREE.Mesh(shinGeo, pantsMat);
      shin.castShadow = true;
      knee.add(shin);

      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, -0.37, -0.05);
      shoe.castShadow = true;
      knee.add(shoe);

      const sole = new THREE.Mesh(soleGeo, soleMat);
      sole.position.set(0, -0.415, -0.05);
      knee.add(sole);

      body.add(hip);
      return { hip, knee };
    };

    const leftLegRig = makeLeg(-0.14);
    const rightLegRig = makeLeg(0.14);

    // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm)
    const upperArmGeo = new THREE.CapsuleGeometry(0.065, 0.2, 4, 8);
    upperArmGeo.translate(0, -0.14, 0);
    const forearmGeo = new THREE.CapsuleGeometry(0.055, 0.18, 4, 8);
    forearmGeo.translate(0, -0.14, 0);

    const makeArm = (sx: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sx, 1.26, 0);
      const upper = new THREE.Mesh(upperArmGeo, jacketMat);
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.28, 0);
      shoulder.add(elbow);

      const fore = new THREE.Mesh(forearmGeo, skinMat);
      fore.castShadow = true;
      elbow.add(fore);

      torso.add(shoulder);
      return { shoulder, elbow };
    };

    const leftArmRig = makeArm(-0.31);
    const rightArmRig = makeArm(0.31);

    // 3D Hoverboard under feet
    const hoverboard = new THREE.Group();
    const deckGeo = new THREE.BoxGeometry(0.56, 0.08, 1.55);
    const deckMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      metalness: 0.7,
      roughness: 0.25,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    hoverboard.add(deck);

    const railGlowGeo = new THREE.BoxGeometry(0.6, 0.035, 1.45);
    const railGlowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const railGlow = new THREE.Mesh(railGlowGeo, railGlowMat);
    railGlow.position.y = -0.035;
    hoverboard.add(railGlow);
    hoverboard.position.y = 0.12;
    hoverboard.visible = false;
    body.add(hoverboard);

    // 3D Jetpack Thrusters
    const jetpack = new THREE.Group();
    const cylGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.48, 10);
    const thrusterMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.85,
      roughness: 0.22,
    });
    const flameGeo = new THREE.ConeGeometry(0.085, 0.45, 8);
    flameGeo.rotateX(Math.PI);
    const flameMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
    for (const sx of [-0.13, 0.13]) {
      const tank = new THREE.Mesh(cylGeo, thrusterMat);
      tank.position.set(sx, 1.08, 0.26);
      jetpack.add(tank);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(sx, 0.65, 0.26);
      jetpack.add(flame);
    }
    jetpack.visible = false;
    torso.add(jetpack);

    // Custom GLSL Fresnel Shield Sphere
    const shieldGeo = new THREE.SphereGeometry(1.12, 24, 18);
    const shieldMat = createShieldMaterial();
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.position.y = 0.95;
    shieldMesh.visible = false;
    root.add(shieldMesh);

    const shadowGeo = new THREE.CircleGeometry(0.56, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.46,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    root.add(shadow);

    this.scene.add(root);
    this.sharedGeos.push(
      chestGeo,
      packGeo,
      headGeo,
      capGeo,
      brimGeo,
      visorGeo,
      thighGeo,
      shinGeo,
      shoeGeo,
      soleGeo,
      upperArmGeo,
      forearmGeo,
      deckGeo,
      railGlowGeo,
      cylGeo,
      flameGeo,
      shieldGeo,
      shadowGeo,
    );
    this.sharedMats.push(
      jacketMat,
      accentMat,
      pantsMat,
      shoeMat,
      soleMat,
      skinMat,
      capMat,
      visorMat,
      deckMat,
      railGlowMat,
      thrusterMat,
      flameMat,
      shieldMat,
      shadowMat,
    );

    return {
      root,
      body,
      torso,
      leftHip: leftLegRig.hip,
      leftKnee: leftLegRig.knee,
      rightHip: rightLegRig.hip,
      rightKnee: rightLegRig.knee,
      leftShoulder: leftArmRig.shoulder,
      leftElbow: leftArmRig.elbow,
      rightShoulder: rightArmRig.shoulder,
      rightElbow: rightArmRig.elbow,
      hoverboard,
      jetpack,
      shieldMesh,
      shieldMat,
      shadow,
    };
  }

  private buildObstacleMesh(obs: Obstacle): THREE.Group {
    const g = new THREE.Group();

    if (obs.kind === 'barrier_low') {
      const mat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.54, obs.length), mat);
      base.position.y = 0.27;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const top = new THREE.Mesh(
        new THREE.BoxGeometry(1.82, LOW_BARRIER_H - 0.54, obs.length * 0.64),
        new THREE.MeshStandardMaterial({ map: this.textures.hazardMap, roughness: 0.48 }),
      );
      top.position.y = 0.54 + (LOW_BARRIER_H - 0.54) * 0.5;
      top.castShadow = true;
      g.add(top);

      const beaconMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
      for (const sx of [-0.74, 0.74]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, obs.length * 0.72), beaconMat);
        b.position.set(sx, LOW_BARRIER_H + 0.05, 0);
        g.add(b);
      }
      return g;
    }

    if (obs.kind === 'barrier_high') {
      const steelMat = new THREE.MeshStandardMaterial({
        color: '#475569',
        metalness: 0.75,
        roughness: 0.35,
      });
      for (const sx of [-1.06, 1.06]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, HIGH_BARRIER_TOP, 0.22),
          steelMat,
        );
        post.position.set(sx, HIGH_BARRIER_TOP * 0.5, 0);
        post.castShadow = true;
        g.add(post);
      }
      const boardH = HIGH_BARRIER_TOP - HIGH_BARRIER_BOTTOM;
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(2.34, boardH, 0.24),
        new THREE.MeshStandardMaterial({ color: '#0f3d3e', roughness: 0.45, metalness: 0.25 }),
      );
      sign.position.y = HIGH_BARRIER_BOTTOM + boardH * 0.5;
      sign.castShadow = true;
      g.add(sign);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.08, 0.22, 0.28),
        new THREE.MeshBasicMaterial({ color: '#22d3ee' }),
      );
      stripe.position.y = HIGH_BARRIER_BOTTOM + 0.24;
      g.add(stripe);
      return g;
    }

    if (obs.kind === 'train_ramp') {
      const w = TRAIN_HALF_W * 2;
      const len = obs.length;
      const hyp = Math.hypot(len, TRAIN_HEIGHT);
      const angle = Math.atan2(TRAIN_HEIGHT, len);

      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.18, hyp),
        new THREE.MeshStandardMaterial({
          map: this.textures.hazardMap,
          roughness: 0.45,
          metalness: 0.55,
        }),
      );
      deck.position.y = TRAIN_HEIGHT * 0.5;
      deck.rotation.x = angle;
      deck.castShadow = true;
      deck.receiveShadow = true;
      g.add(deck);
      return g;
    }

    // Detailed Multi-Part Subway / Metro Express Train
    const w = TRAIN_HALF_W * 2;
    const len = obs.length;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: obs.color,
      metalness: 0.68,
      roughness: 0.3,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: this.textures.vehicleSideMap,
      metalness: 0.52,
      roughness: 0.34,
    });

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(w, TRAIN_HEIGHT - 0.36, len),
      [sideMat, sideMat, bodyMat, bodyMat, bodyMat, bodyMat],
    );
    chassis.position.y = (TRAIN_HEIGHT - 0.36) * 0.5 + 0.32;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    // Rounded roof crown + HVAC pods + pantograph rail
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.88, 0.12, len - 0.2),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.7, roughness: 0.35 }),
    );
    roof.position.y = TRAIN_HEIGHT - 0.02;
    roof.receiveShadow = true;
    g.add(roof);

    const podMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6 });
    for (const pz of [-len * 0.28, len * 0.22]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.14, 1.8), podMat);
      pod.position.set(0, TRAIN_HEIGHT + 0.08, pz);
      g.add(pod);
    }

    // Front cab nose & cowcatcher skirt (+Z faces player)
    const frontZ = len * 0.5 + 0.02;
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.96, 0.3, 0.28),
      new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.8, roughness: 0.4 }),
    );
    skirt.position.set(0, 0.2, frontZ);
    g.add(skirt);

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.8, TRAIN_HEIGHT * 0.32),
      new THREE.MeshStandardMaterial({ color: '#07111e', metalness: 0.92, roughness: 0.08 }),
    );
    glass.position.set(0, TRAIN_HEIGHT * 0.65, frontZ);
    g.add(glass);

    // Illuminated LED destination marquee above windshield
    const marquee = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.56, 0.18),
      new THREE.MeshBasicMaterial({ color: obs.kind === 'train_moving' ? '#38bdf8' : '#f59e0b' }),
    );
    marquee.position.set(0, TRAIN_HEIGHT * 0.88, frontZ);
    g.add(marquee);

    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.96, 0.2),
      new THREE.MeshBasicMaterial({ color: obs.accent }),
    );
    stripe.position.set(0, TRAIN_HEIGHT * 0.42, frontZ);
    g.add(stripe);

    const lightColor = obs.kind === 'train_moving' ? '#fef9c3' : '#fb923c';
    const lightMat = new THREE.MeshBasicMaterial({ color: lightColor });
    for (const sx of [-w * 0.31, w * 0.31]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), lightMat);
      lamp.position.set(sx, 0.66, frontZ + 0.01);
      g.add(lamp);
    }

    // GLSL Volumetric Headlight Beam Cones on oncoming moving trains
    if (obs.kind === 'train_moving') {
      const beamGeo = new THREE.ConeGeometry(1.55, 9.5, 16, 1, true);
      beamGeo.rotateX(-Math.PI / 2);
      const beam = new THREE.Mesh(beamGeo, this.beamMat);
      beam.position.set(0, 0.72, frontZ + 4.75);
      g.add(beam);
    }

    // Wheel bogies
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, w + 0.08, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.75 });
    for (const wz of [-len * 0.36, -len * 0.14, len * 0.14, len * 0.36]) {
      const wh = new THREE.Mesh(wheelGeo, wheelMat);
      wh.position.set(0, 0.32, wz);
      g.add(wh);
    }

    return g;
  }

  private buildPowerUpMesh(pu: PowerUpItem): THREE.Group {
    const g = new THREE.Group();
    const colorMap = {
      magnet: '#38bdf8',
      jetpack: '#fb923c',
      multiplier: '#c084fc',
      board: '#10b981',
    };
    const col = colorMap[pu.kind];

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.75,
        metalness: 0.65,
        roughness: 0.2,
      }),
    );
    g.add(core);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = Math.PI * 0.35;
    g.add(ring);

    return g;
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public render(world: WorldState, dt: number): void {
    this.textures.asphaltMap.offset.y = -(world.distance / 17.85);
    this.textures.asphaltRoughness.offset.y = -(world.distance / 17.85);

    this.skyMat.uniforms.uTime.value = world.elapsed;
    const warpTarget = world.warpActive ? 1 : 0;
    this.skyMat.uniforms.uWarp.value +=
      (warpTarget - this.skyMat.uniforms.uWarp.value) * (1 - Math.exp(-6 * Math.max(dt, 0.016)));

    const lampPeriod = 22;
    const lampOffset = world.distance % lampPeriod;
    for (let i = 0; i < this.lampPosts.length; i++) {
      const pairIdx = Math.floor(i / 2);
      const wz = pairIdx * lampPeriod - lampOffset - 6;
      this.lampPosts[i].position.z = -wz;
    }

    const bPeriod = 22;
    const bOffset = world.distance % bPeriod;
    for (let i = 0; i < this.buildings.length; i++) {
      const pairIdx = Math.floor(i / 2);
      const wz = pairIdx * bPeriod - bOffset - 10;
      this.buildings[i].position.z = -wz;
    }

    for (const tr of this.trafficStreaks) {
      tr.z += tr.speed * dt;
      if (tr.z > 20) tr.z = -170;
      if (tr.z < -175) tr.z = 15;
      tr.mesh.position.z = tr.z;
    }

    this.fog.density = 0.0072 + (world.warpActive ? 0.0022 : 0);
    this.fog.color.set(world.warpActive ? '#0c1f33' : '#151d2e');

    // Runner position, articulated stride, hoverboard, jetpack & GLSL shield
    const p = world.player;
    this.runner.root.position.set(p.x, 0, 0);
    this.runner.body.position.y = p.y;
    this.runnerLight.position.set(p.x, p.y + 2.1, 1.0);
    this.sunLight.position.set(p.x + 16, 30, 14);
    this.sunLight.target.position.set(p.x, 0, -18);

    const flicker =
      !world.immortal &&
      (p.stumbleTimer > 0 || p.invulnTimer > 0) &&
      Math.floor(world.elapsed * 18) % 2 === 0;
    this.runner.body.visible = !flicker;

    const shadowScale = Math.max(0.35, 1 - p.y * 0.11);
    this.runner.shadow.scale.set(shadowScale, shadowScale, 1);

    const lean = (p.lane * LANE_WIDTH - p.x) * 0.12;
    this.runner.body.rotation.z = -lean;

    const onBoard = world.boardTimer > 0 && world.jetpackTimer <= 0;
    this.runner.hoverboard.visible = onBoard;
    this.runner.jetpack.visible = world.jetpackTimer > 0;

    // GLSL Shield visibility & color
    const shieldActive = world.immortal || onBoard || p.invulnTimer > 0;
    this.runner.shieldMesh.visible = shieldActive;
    if (shieldActive) {
      this.runner.shieldMesh.position.y = p.y + 0.95;
      this.runner.shieldMat.uniforms.uTime.value = world.elapsed;
      this.runner.shieldMat.uniforms.uPulse.value = p.shieldPulse;
      this.runner.shieldMat.uniforms.uColor.value.set(
        world.immortal ? '#10b981' : '#38bdf8',
      );
      this.runner.shieldMat.uniforms.uOpacity.value = world.immortal ? 0.24 : 0.34;
    }

    if (p.rolling) {
      this.runner.body.scale.set(1, 0.56, 1);
      this.runner.body.position.y = p.y + 0.44;
      this.runner.body.rotation.x = -world.elapsed * 15;
      this.runner.body.rotation.y = 0;
    } else if (world.jetpackTimer > 0) {
      this.runner.body.rotation.x = 0.26;
      this.runner.body.rotation.y = 0;
      this.runner.body.scale.set(1, 1, 1);
      this.runner.leftHip.rotation.x = -0.35;
      this.runner.rightHip.rotation.x = 0.15;
      this.runner.leftKnee.rotation.x = 0.7;
      this.runner.rightKnee.rotation.x = 0.5;
      this.runner.leftShoulder.rotation.x = -0.5;
      this.runner.rightShoulder.rotation.x = -0.5;
    } else if (onBoard) {
      // Hoverboard surf stance
      this.runner.body.rotation.x = 0.04;
      this.runner.body.rotation.y = 0.48;
      this.runner.body.position.y = p.y + 0.15 + Math.sin(world.elapsed * 7) * 0.04;
      this.runner.body.scale.set(2 - p.squash, p.squash, 2 - p.squash);
      this.runner.leftHip.rotation.x = 0.32;
      this.runner.rightHip.rotation.x = -0.25;
      this.runner.leftKnee.rotation.x = -0.5;
      this.runner.rightKnee.rotation.x = -0.4;
      this.runner.leftShoulder.rotation.z = 0.45;
      this.runner.rightShoulder.rotation.z = -0.45;
    } else {
      // Articulated athletic sprint
      this.runner.body.rotation.x = 0.12;
      this.runner.body.rotation.y = 0;
      this.runner.body.scale.set(2 - p.squash, p.squash, 2 - p.squash);
      this.runner.leftShoulder.rotation.z = 0;
      this.runner.rightShoulder.rotation.z = 0;

      if (p.onGround) {
        const phase = p.runCycle;
        const lSwing = Math.sin(phase);
        const rSwing = Math.sin(phase + Math.PI);
        this.runner.leftHip.rotation.x = lSwing * 0.9;
        this.runner.rightHip.rotation.x = rSwing * 0.9;
        this.runner.leftKnee.rotation.x = -Math.max(0, -lSwing) * 1.15 - 0.15;
        this.runner.rightKnee.rotation.x = -Math.max(0, -rSwing) * 1.15 - 0.15;
        this.runner.leftShoulder.rotation.x = rSwing * 0.85;
        this.runner.rightShoulder.rotation.x = lSwing * 0.85;
        this.runner.leftElbow.rotation.x = 0.85;
        this.runner.rightElbow.rotation.x = 0.85;
        this.runner.torso.rotation.y = lSwing * 0.08;
      } else {
        this.runner.leftHip.rotation.x = 0.65;
        this.runner.rightHip.rotation.x = -0.45;
        this.runner.leftKnee.rotation.x = -0.85;
        this.runner.rightKnee.rotation.x = -0.35;
        this.runner.leftShoulder.rotation.x = 0.8;
        this.runner.rightShoulder.rotation.x = -0.6;
      }
    }

    // Sync Obstacles
    const activeObsIds = new Set<number>();
    for (const obs of world.obstacles) {
      if (obs.z > VISIBLE_Z || obs.z + obs.length < -16) continue;
      activeObsIds.add(obs.id);
      let mesh = this.obstacleMeshes.get(obs.id);
      if (!mesh) {
        mesh = this.buildObstacleMesh(obs);
        this.scene.add(mesh);
        this.obstacleMeshes.set(obs.id, mesh);
      }
      mesh.position.set(obs.lane * LANE_WIDTH, 0, -(obs.z + obs.length * 0.5));
    }
    for (const [id, mesh] of this.obstacleMeshes) {
      if (!activeObsIds.has(id)) {
        this.scene.remove(mesh);
        this.obstacleMeshes.delete(id);
      }
    }

    // Sync Multi-Layer Beveled Coins
    const activeCoinIds = new Set<number>();
    for (const c of world.coinItems) {
      if (c.collected || c.z > VISIBLE_Z || c.z < -8) continue;
      activeCoinIds.add(c.id);
      let mesh = this.coinMeshes.get(c.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const core = new THREE.Mesh(this.coinCoreGeo, this.coinMat);
        core.castShadow = true;
        const rim = new THREE.Mesh(this.coinRimGeo, this.coinRimMat);
        const emblem = new THREE.Mesh(this.coinEmblemGeo, this.coinRimMat);
        mesh.add(core, rim, emblem);
        this.scene.add(mesh);
        this.coinMeshes.set(c.id, mesh);
      }
      const bob = Math.sin(world.elapsed * 4.8 + c.id * 0.5) * 0.09;
      mesh.position.set(c.x, c.y + bob, -c.z);
      mesh.rotation.y = world.elapsed * 3.8 + c.id * 0.4;
    }
    for (const [id, mesh] of this.coinMeshes) {
      if (!activeCoinIds.has(id)) {
        this.scene.remove(mesh);
        this.coinMeshes.delete(id);
      }
    }

    // Sync Power-Up Pickups
    const activePuIds = new Set<number>();
    for (const pu of world.powerUps) {
      if (pu.collected || pu.z > VISIBLE_Z || pu.z < -8) continue;
      activePuIds.add(pu.id);
      let mesh = this.powerUpMeshes.get(pu.id);
      if (!mesh) {
        mesh = this.buildPowerUpMesh(pu);
        this.scene.add(mesh);
        this.powerUpMeshes.set(pu.id, mesh);
      }
      const bob = Math.sin(world.elapsed * 4 + pu.id) * 0.14;
      mesh.position.set(pu.lane * LANE_WIDTH, pu.y + bob, -pu.z);
      mesh.rotation.y = world.elapsed * 2.8;
    }
    for (const [id, mesh] of this.powerUpMeshes) {
      if (!activePuIds.has(id)) {
        this.scene.remove(mesh);
        this.powerUpMeshes.delete(id);
      }
    }

    // Sync Particles
    while (this.particleMeshes.length < world.particles.length) {
      const m = new THREE.Mesh(
        this.particleGeo,
        new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      );
      this.scene.add(m);
      this.particleMeshes.push(m);
    }
    for (let i = 0; i < this.particleMeshes.length; i++) {
      const m = this.particleMeshes[i];
      const pt = world.particles[i];
      if (!pt) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(pt.x, pt.y, -pt.z);
      const scale = pt.size * Math.max(0.1, pt.life / pt.maxLife);
      m.scale.setScalar(scale);
      (m.material as THREE.MeshBasicMaterial).color.set(pt.color);
    }

    // Fixed & Responsive 3D/4D Camera Rig
    const camMode = world.camera.mode;
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (camMode === 'low_pro') {
      targetPos.set(p.x * 0.78, 1.95 + p.y * 0.65, 4.9);
      targetLook.set(p.x * 0.68, 1.25 + p.y * 0.58, -24);
    } else if (camMode === 'hyper_4d') {
      targetPos.set(p.x * 0.6 + 2.5, 4.6 + p.y * 0.5, 6.8);
      targetLook.set(p.x * 0.45, 1.1 + p.y * 0.45, -18);
    } else {
      // Crisp centered Subway-Surfers-style 3D chase angle
      targetPos.set(world.camera.x, 3.55 + p.y * 0.68, 6.2);
      targetLook.set(p.x * 0.62, 1.35 + p.y * 0.55, -24);
    }

    const lerpRate = 1 - Math.exp(-11 * Math.max(dt, 0.016));
    this.camCurrentPos.lerp(targetPos, lerpRate);
    this.camCurrentLook.lerp(targetLook, lerpRate);

    const shakeX =
      world.camera.shake > 0 ? (Math.random() - 0.5) * world.camera.shake * 0.65 : 0;
    const shakeY =
      world.camera.shake > 0 ? (Math.random() - 0.5) * world.camera.shake * 0.45 : 0;

    this.camera.position.set(
      this.camCurrentPos.x + shakeX,
      this.camCurrentPos.y + shakeY,
      this.camCurrentPos.z,
    );
    this.camera.lookAt(this.camCurrentLook);
    this.camera.rotation.z += world.camera.tilt * (world.warpActive ? 1.5 : 1);

    const baseFov = camMode === 'low_pro' ? 66 : camMode === 'hyper_4d' ? 58 : 60;
    this.camera.fov = baseFov + world.camera.fovBoost;
    this.camera.updateProjectionMatrix();

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.coinCoreGeo.dispose();
    this.coinRimGeo.dispose();
    this.coinEmblemGeo.dispose();
    this.coinMat.dispose();
    this.coinRimMat.dispose();
    this.particleGeo.dispose();
    Object.values(this.textures).forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
