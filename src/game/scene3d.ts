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
import { createProceduralTextures, type ProceduralTextures } from './textures';
import type { Obstacle, WorldState } from './types';

interface RunnerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  shadow: THREE.Mesh;
}

interface TrafficStreak {
  mesh: THREE.Mesh;
  side: -1 | 1;
  speed: number;
  z: number;
}

export class RoadDashScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private textures: ProceduralTextures;
  private runner: RunnerRig;

  private obstacleMeshes = new Map<number, THREE.Group>();
  private coinMeshes = new Map<number, THREE.Mesh>();
  private particleMeshes: THREE.Mesh[] = [];
  private lampPosts: THREE.Group[] = [];
  private buildings: THREE.Mesh[] = [];
  private trafficStreaks: TrafficStreak[] = [];

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private coinGeo: THREE.CylinderGeometry;
  private coinMat: THREE.MeshStandardMaterial;
  private particleGeo: THREE.BoxGeometry;

  private sunLight: THREE.DirectionalLight;
  private ambientHemi: THREE.HemisphereLight;
  private camCurrentPos = new THREE.Vector3(0.65, 3.2, 6.6);
  private camCurrentLook = new THREE.Vector3(0, 1.2, -22);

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
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#131927');
    this.fog = new THREE.FogExp2('#131927', 0.0085);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 260);
    this.textures = createProceduralTextures();

    // Atmospheric lighting
    this.ambientHemi = new THREE.HemisphereLight('#88a4cc', '#181c26', 0.9);
    this.scene.add(this.ambientHemi);

    this.sunLight = new THREE.DirectionalLight('#ffd7b0', 2.0);
    this.sunLight.position.set(16, 28, 12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.camera.left = -22;
    this.sunLight.shadow.camera.right = 22;
    this.sunLight.shadow.camera.top = 60;
    this.sunLight.shadow.camera.bottom = -20;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.65);
    rimLight.position.set(-14, 10, -25);
    this.scene.add(rimLight);

    // Horizon sunset glow disc
    const sunDiscGeo = new THREE.CircleGeometry(28, 32);
    const sunDiscMat = new THREE.MeshBasicMaterial({
      color: '#ff9a62',
      transparent: true,
      opacity: 0.28,
      fog: false,
    });
    const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    sunDisc.position.set(0, 14, -210);
    this.scene.add(sunDisc);
    this.sharedGeos.push(sunDiscGeo);
    this.sharedMats.push(sunDiscMat);

    this.buildExpressway();
    this.buildSceneryPools();
    this.runner = this.buildRunner();

    this.coinGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 16);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#92400e',
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.22,
    });
    this.particleGeo = new THREE.BoxGeometry(1, 1, 1);
  }

  private buildExpressway(): void {
    const roadW = TRACK_HALF_WIDTH * 2;
    const roadGeo = new THREE.PlaneGeometry(roadW, 240);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltMap,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.58,
      metalness: 0.18,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.position.set(0, 0, -95);
    road.receiveShadow = true;
    this.scene.add(road);
    this.sharedGeos.push(roadGeo);
    this.sharedMats.push(roadMat);

    // Outer shoulder ground
    const groundGeo = new THREE.PlaneGeometry(240, 240);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#10141d',
      roughness: 0.92,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(0, -0.04, -95);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.sharedGeos.push(groundGeo);
    this.sharedMats.push(groundMat);

    // Concrete expressway curbs & steel guardrails
    const curbGeo = new THREE.BoxGeometry(0.45, 0.28, 240);
    const curbMat = new THREE.MeshStandardMaterial({
      color: '#374151',
      roughness: 0.85,
      metalness: 0.1,
    });
    const railGeo = new THREE.BoxGeometry(0.12, 0.22, 240);
    const railMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.4,
      metalness: 0.8,
    });

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * (TRACK_HALF_WIDTH + 0.22), 0.12, -95);
      curb.receiveShadow = true;
      this.scene.add(curb);

      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * (TRACK_HALF_WIDTH + 0.36), 0.62, -95);
      this.scene.add(rail);
    }

    this.sharedGeos.push(curbGeo, railGeo);
    this.sharedMats.push(curbMat, railMat);
  }

  private buildSceneryPools(): void {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.8, 8);
    const armGeo = new THREE.BoxGeometry(1.7, 0.09, 0.1);
    const lampGeo = new THREE.BoxGeometry(0.42, 0.08, 0.2);
    const poolGeo = new THREE.PlaneGeometry(5.2, 5.2);
    poolGeo.rotateX(-Math.PI / 2);

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      metalness: 0.78,
      roughness: 0.35,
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
      arm.position.set(-side * 0.8, 5.75, 0);
      g.add(arm);

      const lamp = new THREE.Mesh(lampGeo, ledMat);
      lamp.position.set(-side * 1.45, 5.68, 0);
      g.add(lamp);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(-side * 1.6, 0.02, 0);
      g.add(pool);

      g.position.set(side * (TRACK_HALF_WIDTH + 0.75), 0, 0);
      this.scene.add(g);
      this.lampPosts.push(g);
    }

    // Flanking city towers
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      map: this.textures.buildingMap,
      roughness: 0.45,
      metalness: 0.35,
    });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 10 + (i % 3) * 3.5;
      const d = 14 + (i % 4) * 3;
      const h = 22 + ((i * 7) % 5) * 8;
      const m = new THREE.Mesh(bGeo, bMat);
      m.scale.set(w, h, d);
      m.position.set(side * (TRACK_HALF_WIDTH + 14 + (i % 3) * 4), h * 0.5 - 0.1, -i * 11);
      this.scene.add(m);
      this.buildings.push(m);
    }

    // Lively outer service-road traffic light streaks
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
        side,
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
    root.add(body);

    const jacketMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.48,
      metalness: 0.25,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.72,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d6a584',
      roughness: 0.6,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.9,
      roughness: 0.1,
    });

    const torsoGeo = new THREE.BoxGeometry(0.5, 0.64, 0.28);
    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.y = 1.02;
    torso.castShadow = true;
    body.add(torso);

    const packGeo = new THREE.BoxGeometry(0.34, 0.42, 0.14);
    const pack = new THREE.Mesh(packGeo, trimMat);
    pack.position.set(0, 1.04, 0.19);
    pack.castShadow = true;
    body.add(pack);

    const headGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.54;
    head.castShadow = true;
    body.add(head);

    const helmetGeo = new THREE.BoxGeometry(0.34, 0.16, 0.34);
    const helmet = new THREE.Mesh(helmetGeo, jacketMat);
    helmet.position.y = 1.64;
    body.add(helmet);

    const visorGeo = new THREE.BoxGeometry(0.32, 0.08, 0.08);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.56, -0.15);
    body.add(visor);

    const legGeo = new THREE.BoxGeometry(0.18, 0.68, 0.2);
    legGeo.translate(0, -0.34, 0);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.14, 0.7, 0);
    leftLeg.castShadow = true;
    body.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.14, 0.7, 0);
    rightLeg.castShadow = true;
    body.add(rightLeg);

    const armGeo = new THREE.BoxGeometry(0.14, 0.56, 0.16);
    armGeo.translate(0, -0.26, 0);
    const leftArm = new THREE.Mesh(armGeo, jacketMat);
    leftArm.position.set(-0.33, 1.28, 0);
    leftArm.castShadow = true;
    body.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, jacketMat);
    rightArm.position.set(0.33, 1.28, 0);
    rightArm.castShadow = true;
    body.add(rightArm);

    const shadowGeo = new THREE.CircleGeometry(0.52, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.42,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    root.add(shadow);

    this.scene.add(root);
    this.sharedGeos.push(torsoGeo, packGeo, headGeo, helmetGeo, visorGeo, legGeo, armGeo, shadowGeo);
    this.sharedMats.push(jacketMat, trimMat, pantsMat, skinMat, visorMat, shadowMat);

    return { root, body, leftLeg, rightLeg, leftArm, rightArm, shadow };
  }

  private buildObstacleMesh(obs: Obstacle): THREE.Group {
    const g = new THREE.Group();

    if (obs.kind === 'barrier_low') {
      const mat = new THREE.MeshStandardMaterial({
        color: '#64748b',
        roughness: 0.85,
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.55, obs.length), mat);
      base.position.y = 0.275;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const top = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, LOW_BARRIER_H - 0.55, obs.length * 0.65),
        new THREE.MeshStandardMaterial({ map: this.textures.hazardMap, roughness: 0.5 }),
      );
      top.position.y = 0.55 + (LOW_BARRIER_H - 0.55) * 0.5;
      top.castShadow = true;
      g.add(top);

      // Amber reflector beacons
      const beaconMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
      for (const sx of [-0.72, 0.72]) {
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
      for (const sx of [-1.05, 1.05]) {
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
        new THREE.BoxGeometry(2.3, boardH, 0.24),
        new THREE.MeshStandardMaterial({
          color: '#0f3d3e',
          roughness: 0.45,
          metalness: 0.25,
        }),
      );
      sign.position.y = HIGH_BARRIER_BOTTOM + boardH * 0.5;
      sign.castShadow = true;
      g.add(sign);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.05, 0.22, 0.28),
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
          roughness: 0.48,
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

    // 3D Express Transit Rig / Train Car
    const w = TRAIN_HALF_W * 2;
    const len = obs.length;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: obs.color,
      metalness: 0.65,
      roughness: 0.32,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: this.textures.vehicleSideMap,
      metalness: 0.5,
      roughness: 0.35,
    });

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(w, TRAIN_HEIGHT - 0.32, len),
      [sideMat, sideMat, bodyMat, bodyMat, bodyMat, bodyMat],
    );
    chassis.position.y = (TRAIN_HEIGHT - 0.32) * 0.5 + 0.32;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    // Roof HVAC pods
    const podMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.6,
      roughness: 0.4,
    });
    for (const pz of [-len * 0.28, len * 0.22]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.16, 1.8), podMat);
      pod.position.set(0, TRAIN_HEIGHT + 0.08, pz);
      g.add(pod);
    }

    // Front cab windshield + accent bumper (front face is +Z in Three.js, closest to player)
    const frontZ = len * 0.5 + 0.02;
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.78, TRAIN_HEIGHT * 0.34),
      new THREE.MeshStandardMaterial({
        color: '#09111e',
        metalness: 0.9,
        roughness: 0.1,
      }),
    );
    glass.position.set(0, TRAIN_HEIGHT * 0.68, frontZ);
    g.add(glass);

    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.94, 0.22),
      new THREE.MeshBasicMaterial({ color: obs.accent }),
    );
    stripe.position.set(0, TRAIN_HEIGHT * 0.42, frontZ);
    g.add(stripe);

    const lightColor = obs.kind === 'train_moving' ? '#fef9c3' : '#fb923c';
    const lightMat = new THREE.MeshBasicMaterial({ color: lightColor });
    for (const sx of [-w * 0.3, w * 0.3]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), lightMat);
      lamp.position.set(sx, 0.66, frontZ + 0.01);
      g.add(lamp);
    }

    // Translucent volumetric-style headlight beams for oncoming moving rigs
    if (obs.kind === 'train_moving') {
      const beamGeo = new THREE.ConeGeometry(1.5, 8.5, 16, 1, true);
      beamGeo.rotateX(-Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: '#fef08a',
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 0.75, frontZ + 4.25);
      g.add(beam);
    }

    // Dark wheel bogies along bottom
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, w + 0.06, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 });
    for (const wz of [-len * 0.35, 0, len * 0.35]) {
      const wh = new THREE.Mesh(wheelGeo, wheelMat);
      wh.position.set(0, 0.32, wz);
      g.add(wh);
    }

    return g;
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public render(world: WorldState, dt: number): void {
    // Scroll road texture smoothly with distance
    this.textures.asphaltMap.offset.y = -(world.distance / 17.14);
    this.textures.asphaltRoughness.offset.y = -(world.distance / 17.14);

    // Scroll streetlamps & buildings smoothly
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

    // Animate outer highway traffic streaks
    for (const tr of this.trafficStreaks) {
      tr.z += tr.speed * dt;
      if (tr.z > 20) tr.z = -170;
      if (tr.z < -175) tr.z = 15;
      tr.mesh.position.z = tr.z;
    }

    // Shift atmosphere slightly cooler during 4D Chrono-Shift
    const warpMix = world.warpActive ? 1 : 0;
    this.fog.density = 0.0085 + warpMix * 0.0025;
    this.fog.color.set(world.warpActive ? '#0c1c2c' : '#131927');
    (this.scene.background as THREE.Color).set(world.warpActive ? '#0c1c2c' : '#131927');

    // Update runner rig
    const p = world.player;
    this.runner.root.position.set(p.x, 0, 0);
    this.runner.body.position.y = p.y;
    const flicker = p.stumbleTimer > 0 && Math.floor(world.elapsed * 18) % 2 === 0;
    this.runner.body.visible = !flicker;

    const shadowScale = Math.max(0.42, 1 - p.y * 0.14);
    this.runner.shadow.scale.set(shadowScale, shadowScale, 1);

    const lean = (p.lane * LANE_WIDTH - p.x) * 0.11;
    this.runner.body.rotation.z = -lean;

    if (p.rolling) {
      this.runner.body.scale.set(1, 0.6, 1);
      this.runner.body.position.y = p.y + 0.45;
      this.runner.body.rotation.x = -world.elapsed * 14;
    } else {
      this.runner.body.rotation.x = 0.08;
      this.runner.body.scale.set(2 - p.squash, p.squash, 2 - p.squash);
      const swing = p.onGround ? Math.sin(p.runCycle) * 0.85 : 0.65;
      this.runner.leftLeg.rotation.x = swing;
      this.runner.rightLeg.rotation.x = -swing;
      this.runner.leftArm.rotation.x = -swing * 0.9;
      this.runner.rightArm.rotation.x = swing * 0.9;
    }

    // Sync obstacles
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

    // Sync coins
    const activeCoinIds = new Set<number>();
    for (const c of world.coinItems) {
      if (c.collected || c.z > VISIBLE_Z || c.z < -8) continue;
      activeCoinIds.add(c.id);
      let mesh = this.coinMeshes.get(c.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.coinMeshes.set(c.id, mesh);
      }
      const bob = Math.sin(world.elapsed * 4.5 + c.id * 0.5) * 0.09;
      mesh.position.set(c.lane * LANE_WIDTH + c.xOffset, c.y + bob, -c.z);
      mesh.rotation.y = world.elapsed * 3.6 + c.id * 0.4;
    }
    for (const [id, mesh] of this.coinMeshes) {
      if (!activeCoinIds.has(id)) {
        this.scene.remove(mesh);
        this.coinMeshes.delete(id);
      }
    }

    // Sync particles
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

    // Camera modes (3D Chase, Low Apex, 4D Skew) + Warp FOV
    const camMode = world.camera.mode;
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (camMode === 'low_pro') {
      targetPos.set(p.x * 0.65, 1.72 + p.y * 0.55, 5.2);
      targetLook.set(p.x * 0.4, 1.2 + p.y * 0.5, -24);
    } else if (camMode === 'hyper_4d') {
      targetPos.set(p.x * 0.42 + 4.3, 5.1 + p.y * 0.45, 7.6);
      targetLook.set(p.x * 0.25, 0.9 + p.y * 0.4, -15);
    } else {
      targetPos.set(world.camera.x + 0.65, 3.25 + p.y * 0.58, 6.7);
      targetLook.set(p.x * 0.35, 1.2 + p.y * 0.5, -22);
    }

    const lerpRate = Math.min(1, dt * 8);
    this.camCurrentPos.lerp(targetPos, lerpRate);
    this.camCurrentLook.lerp(targetLook, lerpRate);

    const shakeX =
      world.camera.shake > 0 ? (Math.random() - 0.5) * world.camera.shake * 0.7 : 0;
    const shakeY =
      world.camera.shake > 0 ? (Math.random() - 0.5) * world.camera.shake * 0.5 : 0;

    this.camera.position.set(
      this.camCurrentPos.x + shakeX,
      this.camCurrentPos.y + shakeY,
      this.camCurrentPos.z,
    );
    this.camera.lookAt(this.camCurrentLook);
    this.camera.rotation.z += world.camera.tilt * (world.warpActive ? 1.5 : 1);

    const baseFov = camMode === 'low_pro' ? 66 : camMode === 'hyper_4d' ? 56 : 60;
    this.camera.fov = baseFov + world.camera.fovBoost;
    this.camera.updateProjectionMatrix();

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.coinGeo.dispose();
    this.coinMat.dispose();
    this.particleGeo.dispose();
    Object.values(this.textures).forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
