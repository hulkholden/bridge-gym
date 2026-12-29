import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getNumberCardPips, isCourtRank } from '../bridge/cardPips';
import { getAlternatingDummySuitOrder } from '../bridge/cards';
import {
  formatContract,
  rankLabel,
  strainSymbol,
  type Card,
  type Contract,
  type Seat,
  type Strain,
  type Suit,
} from '../bridge/types';
import type { GameSpeed } from '../storage/stats';

export type CameraMode = 'orbit' | 'topdown';

interface ActiveCardAnim {
  mesh: THREE.Group;
  seat: Seat;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startRotZ: number;
  endRotZ: number;
  t: number;
  duration: number;
  sweeping?: boolean;
}

const FELT_Y = 0.761;

const SEAT_ORIGINS: Record<Seat, THREE.Vector3> = {
  N: new THREE.Vector3(0, FELT_Y + 0.04, -0.44),
  S: new THREE.Vector3(0, FELT_Y + 0.04, 0.44),
  W: new THREE.Vector3(-0.44, FELT_Y + 0.04, 0),
  E: new THREE.Vector3(0.44, FELT_Y + 0.04, 0),
};

const SEAT_TARGETS: Record<Seat, THREE.Vector3> = {
  N: new THREE.Vector3(0, FELT_Y, -0.155),
  S: new THREE.Vector3(0, FELT_Y, 0.155),
  W: new THREE.Vector3(-0.155, FELT_Y, 0),
  E: new THREE.Vector3(0.155, FELT_Y, 0),
};

const SEAT_ROT_Y: Record<Seat, number> = {
  N: 0,
  S: 0,
  W: 0,
  E: 0,
};

const CARD_UI_FONT =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function suitHex(suit: Suit, fourColor: boolean): string {
  if (fourColor) {
    switch (suit) {
      case 'S':
        return '#1a1e26';
      case 'H':
        return '#c62828';
      case 'D':
        return '#1565c0';
      case 'C':
        return '#187a42';
    }
  }
  return suit === 'H' || suit === 'D' ? '#c62828' : '#1a1e26';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

type CardVisualState = 'normal' | 'playable' | 'selected' | 'hint' | 'muted';

export interface DummyHand3DConfig {
  readonly seat: 'N' | 'E' | 'W';
  readonly cards: readonly Card[];
  readonly trumpStrain?: Strain;
  readonly interactive: boolean;
  readonly legalIds?: ReadonlySet<string>;
  readonly selectedCardId?: string | null;
  readonly hintedCardId?: string | null;
}

function createCardTexture(
  card: Card,
  fourColor: boolean,
  visual: CardVisualState = 'normal',
): THREE.CanvasTexture {
  const w = 512;
  const h = 716;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Transparent corners outside the rounded playing card
  ctx.clearRect(0, 0, w, h);

  // 100% opaque cardstock face (soft muted stone when illegal, crisp ivory otherwise)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (visual === 'muted') {
    bgGrad.addColorStop(0, '#e3ded2');
    bgGrad.addColorStop(1, '#d6d0c2');
  } else {
    bgGrad.addColorStop(0, '#fffdf9');
    bgGrad.addColorStop(1, '#f7f1e4');
  }

  const borderW =
    visual === 'selected' || visual === 'hint'
      ? 26
      : visual === 'playable'
        ? 20
        : 10;
  const borderInset = borderW / 2 + 2;
  drawRoundedRect(ctx, borderInset, borderInset, w - borderInset * 2, h - borderInset * 2, 42);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  if (visual === 'selected' || visual === 'hint') {
    ctx.strokeStyle = '#ffd86b';
  } else if (visual === 'playable') {
    ctx.strokeStyle = '#dfae42';
  } else if (visual === 'muted') {
    ctx.strokeStyle = '#a8a091';
  } else {
    ctx.strokeStyle = '#b5ab96';
  }
  ctx.lineWidth = borderW;
  ctx.stroke();

  const color = suitHex(card.suit, fourColor);
  const rank = rankLabel(card.rank);
  const sym = strainSymbol(card.suit);

  // Unified classic index: bold rank cleanly in the top 21% strip, suit symbol directly below it.
  // Stacking cards in Dummy exposes ONLY the crisp rank without any overlapping suit or pips!
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = rank === '10' ? `800 116px ${CARD_UI_FONT}` : `800 134px ${CARD_UI_FONT}`;
  ctx.fillText(rank, 92, 22);
  ctx.font = `800 136px ${CARD_UI_FONT}`;
  ctx.fillText(sym, 92, 162);

  // Inner artwork box starts cleanly below the top rank band (y >= 166)
  const innerX = 176;
  const innerY = 166;
  const innerW = w - innerX - 30;
  const innerH = h - innerY - 46;
  const innerCx = innerX + innerW / 2;
  const innerCy = innerY + innerH / 2;

  const pips = getNumberCardPips(card.rank);
  ctx.fillStyle = color;

  if (pips) {
    const pipSize = card.rank >= 8 ? 114 : 138;
    ctx.font = `700 ${pipSize}px ${CARD_UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const p of pips) {
      const px = innerX + p.x * innerW;
      const py = innerY + p.y * innerH;
      ctx.save();
      ctx.translate(px, py);
      if (p.flip) ctx.rotate(Math.PI);
      ctx.fillText(sym, 0, 0);
      ctx.restore();
    }
  } else if (isCourtRank(card.rank)) {
    const bw = innerW * 0.92;
    const bh = innerH * 0.88;
    const bx = innerCx - bw / 2;
    const by = innerCy - bh / 2;
    drawRoundedRect(ctx, bx, by, bw, bh, 24);
    ctx.fillStyle = 'rgba(216, 180, 108, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#cbb06e';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 166px ${CARD_UI_FONT}`;
    ctx.fillText(rank, innerCx, innerCy - 54);
    ctx.font = `700 140px ${CARD_UI_FONT}`;
    ctx.fillText(sym, innerCx, innerCy + 96);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 250px ${CARD_UI_FONT}`;
    ctx.fillText(sym, innerCx, innerCy + 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const SEAT_FULL_NAME: Record<Seat, string> = {
  N: 'North',
  E: 'East',
  S: 'South',
  W: 'West',
};

function createContractWatermarkTexture(
  contract: Contract,
  fourColor: boolean,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Delicate woven brass club-table ring on the emerald felt
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(223, 188, 114, 0.24)';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 208, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(223, 188, 114, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Soft dark-emerald medallion fill so the watermark reads cleanly
  ctx.beginPath();
  ctx.arc(cx, cy, 204, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 34, 21, 0.28)';
  ctx.fill();

  const sym = strainSymbol(contract.strain);
  let emblemColor = 'rgba(246, 236, 206, 0.36)';
  if (contract.strain === 'H') {
    emblemColor = 'rgba(255, 118, 112, 0.42)';
  } else if (contract.strain === 'D') {
    emblemColor = fourColor ? 'rgba(116, 182, 255, 0.44)' : 'rgba(255, 118, 112, 0.42)';
  } else if (contract.strain === 'C') {
    emblemColor = fourColor ? 'rgba(116, 228, 162, 0.42)' : 'rgba(235, 242, 236, 0.32)';
  } else if (contract.strain === 'S') {
    emblemColor = 'rgba(235, 242, 236, 0.34)';
  }

  // Huge trump suit / NT emblem right in the middle of the felt
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = emblemColor;
  ctx.font = contract.strain === 'NT' ? `800 180px ${CARD_UI_FONT}` : `700 260px ${CARD_UI_FONT}`;
  ctx.fillText(sym, cx, cy - 26);

  // Clear contract call & declarer banner below the emblem
  ctx.fillStyle = 'rgba(248, 236, 202, 0.54)';
  ctx.font = `800 62px ${CARD_UI_FONT}`;
  ctx.fillText(formatContract(contract), cx, cy + 124);

  ctx.fillStyle = 'rgba(223, 188, 114, 0.48)';
  ctx.font = `700 32px ${CARD_UI_FONT}`;
  ctx.fillText(`by ${SEAT_FULL_NAME[contract.declarer]}`, cx, cy + 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class TableScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cardGroup = new THREE.Group();
  private dummyGroup = new THREE.Group();
  private dummyHitMeshes: THREE.Mesh[] = [];
  private cardGeo: THREE.PlaneGeometry;
  private dummyCardGeo: THREE.PlaneGeometry;
  private watermarkMesh: THREE.Mesh;
  private watermarkContract: Contract | null = null;
  private dummyConfig: DummyHand3DConfig | null = null;
  private hoveredDummyCardId: string | null = null;
  private onDummyCardTap: ((seat: Seat, cardId: string, isTouch: boolean) => void) | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private textureCache = new Map<string, THREE.CanvasTexture>();
  private activeAnims: ActiveCardAnim[] = [];
  private fourColor = false;
  private playFlightDuration = 0.48;
  private sweepDuration = 0.62;

  private mode: CameraMode = 'orbit';
  private orbitAngle = 0.55;
  private camBlend = 0; // 0 = orbit, 1 = topdown
  private clock = new THREE.Clock();
  private rafId = 0;
  private stackCounter = 0;

  private orbitPos = new THREE.Vector3();
  private topPos = new THREE.Vector3(0, 1.98, 0.04);
  private targetTopPos = new THREE.Vector3(0, 1.98, 0.04);
  private orbitLook = new THREE.Vector3(0, 0.64, 0);
  private topLook = new THREE.Vector3(0, 0.76, 0.02);
  private targetTopLook = new THREE.Vector3(0, 0.76, 0.02);
  private curLook = new THREE.Vector3(0, 0.64, 0);
  private playRect: { top: number; bottom: number; left: number; right: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#18241e');
    this.scene.fog = new THREE.FogExp2('#18241e', 0.14);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 25);
    this.cardGeo = new THREE.PlaneGeometry(0.18, 0.252);
    this.cardGeo.rotateX(-Math.PI / 2);

    this.dummyCardGeo = new THREE.PlaneGeometry(0.126, 0.176);
    this.dummyCardGeo.rotateX(-Math.PI / 2);

    const watermarkGeo = new THREE.PlaneGeometry(0.64, 0.64);
    watermarkGeo.rotateX(-Math.PI / 2);
    const watermarkMat = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.watermarkMesh = new THREE.Mesh(watermarkGeo, watermarkMat);
    this.watermarkMesh.position.set(0, FELT_Y + 0.0005, 0);
    this.watermarkMesh.visible = false;
    this.scene.add(this.watermarkMesh);

    this.setupLightsAndFloor();
    this.scene.add(this.dummyGroup);
    this.scene.add(this.cardGroup);
    this.loadTableModel();

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvas.addEventListener('pointerup', this.handleCanvasPointerUp);
    this.loop();
  }

  private setupLightsAndFloor(): void {
    // Warm parlor hemisphere light
    const hemi = new THREE.HemisphereLight('#fff4de', '#23362a', 0.85);
    this.scene.add(hemi);

    // Warm overhead pendant light casting soft shadows onto table & rug
    const key = new THREE.DirectionalLight('#fff2d6', 1.75);
    key.position.set(1.4, 3.6, 1.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 9;
    const d = 2.4;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    // Gentle cool rim fill so wood grain & mugs pop in 3D orbit
    const fill = new THREE.DirectionalLight('#b7d5e8', 0.45);
    fill.position.set(-2.2, 1.8, -1.8);
    this.scene.add(fill);

    // Subtle warm oak floor plane under the Sculta rug
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 48),
      new THREE.MeshStandardMaterial({
        color: '#261d17',
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.003;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private loadTableModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      './assets/table-scene.glb',
      (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        this.scene.add(root);
      },
      undefined,
      () => {
        // Fallback procedural green table if GLB ever fails to load
        const fallback = new THREE.Mesh(
          new THREE.BoxGeometry(1.06, 0.05, 1.06),
          new THREE.MeshStandardMaterial({ color: '#145a38', roughness: 0.9 }),
        );
        fallback.position.y = 0.735;
        this.scene.add(fallback);
      },
    );
  }

  setCameraMode(mode: CameraMode): void {
    this.mode = mode;
  }

  setFourColorDeck(fourColor: boolean): void {
    if (this.fourColor === fourColor) return;
    this.fourColor = fourColor;
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
    if (this.watermarkContract) {
      this.setContractWatermark(this.watermarkContract);
    }
    if (this.dummyConfig) {
      this.setDummyHand(this.dummyConfig);
    }
  }

  setDummyTapHandler(handler: (seat: Seat, cardId: string, isTouch: boolean) => void): void {
    this.onDummyCardTap = handler;
  }

  setAnimationSpeed(speed: GameSpeed): void {
    switch (speed) {
      case 'brisk':
        this.playFlightDuration = 0.22;
        this.sweepDuration = 0.3;
        break;
      case 'normal':
        this.playFlightDuration = 0.34;
        this.sweepDuration = 0.44;
        break;
      case 'relaxed':
      default:
        this.playFlightDuration = 0.48;
        this.sweepDuration = 0.62;
        break;
    }
  }

  setContractWatermark(contract: Contract | null): void {
    this.watermarkContract = contract;
    const mat = this.watermarkMesh.material as THREE.MeshBasicMaterial;
    if (mat.map) {
      mat.map.dispose();
      mat.map = null;
    }
    if (!contract) {
      this.watermarkMesh.visible = false;
      mat.needsUpdate = true;
      return;
    }
    mat.map = createContractWatermarkTexture(contract, this.fourColor);
    mat.needsUpdate = true;
    this.watermarkMesh.visible = true;
  }

  private getTexture(card: Card, visual: CardVisualState = 'normal'): THREE.CanvasTexture {
    const key = `${card.id}:${this.fourColor ? '4' : '2'}:${visual}`;
    let tex = this.textureCache.get(key);
    if (!tex) {
      tex = createCardTexture(card, this.fourColor, visual);
      this.textureCache.set(key, tex);
    }
    return tex;
  }

  private clearDummyMeshes(): void {
    this.dummyHitMeshes = [];
    while (this.dummyGroup.children.length > 0) {
      const child = this.dummyGroup.children[0]!;
      this.dummyGroup.remove(child);
      if (child instanceof THREE.Group) {
        this.disposeCardGroup(child);
      } else if (child instanceof THREE.Mesh) {
        (child.material as THREE.Material).dispose();
      }
    }
  }

  private updateWatermarkLayout(): void {
    const seat = this.dummyConfig?.seat;
    if (seat === 'W') {
      this.watermarkMesh.position.set(0.155, FELT_Y + 0.0005, 0);
      this.watermarkMesh.scale.setScalar(0.76);
    } else if (seat === 'E') {
      this.watermarkMesh.position.set(-0.155, FELT_Y + 0.0005, 0);
      this.watermarkMesh.scale.setScalar(0.76);
    } else if (seat === 'N') {
      this.watermarkMesh.position.set(0, FELT_Y + 0.0005, 0.16);
      this.watermarkMesh.scale.setScalar(0.76);
    } else {
      this.watermarkMesh.position.set(0, FELT_Y + 0.0005, 0);
      this.watermarkMesh.scale.setScalar(1);
    }
  }

  /**
   * Renders North, East, or West Dummy directly on the 3D green baize playing surface
   * using the unified crisp card texture: grouped by suit, stacked tightly so only each
   * underlying card's rank peeks out, and interactive via Three.js raycasting for North!
   */
  setDummyHand(config: DummyHand3DConfig | null): void {
    this.clearDummyMeshes();

    if (!config || config.cards.length === 0) {
      this.dummyConfig = null;
      this.hoveredDummyCardId = null;
      this.canvas.style.cursor = 'default';
      this.updateWatermarkLayout();
      return;
    }

    this.dummyConfig = {
      ...config,
      cards: [...config.cards],
      legalIds: config.legalIds ? new Set(config.legalIds) : undefined,
    };
    if (!config.interactive) {
      this.hoveredDummyCardId = null;
      this.canvas.style.cursor = 'default';
    }
    this.updateWatermarkLayout();

    const suitOrder = getAlternatingDummySuitOrder(config.trumpStrain);
    const groups: Card[][] = [];
    for (const suit of suitOrder) {
      const list = config.cards
        .filter((c) => c.suit === suit)
        .sort((a, b) => b.rank - a.rank); // Highest at outer edge, lowest fully visible at front
      if (list.length > 0) groups.push(list);
    }

    const cardShort = 0.126;
    const cardLong = 0.176;
    const halfLong = cardLong / 2;
    const outerEdge = 0.422;

    let zStackIdx = 0;

    if (config.seat === 'N') {
      // North Dummy: up to 4 upright suit columns laid along the North edge of the green felt
      const colPitch = 0.152;
      const totalSpanX = (groups.length - 1) * colPitch;
      const startX = -totalSpanX / 2;

      for (let col = 0; col < groups.length; col++) {
        const suitCards = groups[col]!;
        const xPos = startX + col * colPitch;
        // 0.041m step = ~23.3% of cardLong -> exposes ONLY the crisp bold rank with zero overlap!
        const step =
          suitCards.length <= 1
            ? 0
            : Math.min(0.041, 0.215 / (suitCards.length - 1));

        for (let i = 0; i < suitCards.length; i++) {
          const card = suitCards[i]!;
          zStackIdx++;
          const isLegal = !config.interactive || (config.legalIds?.has(card.id) ?? false);
          const isSelected = config.interactive && config.selectedCardId === card.id;
          const isHinted = config.interactive && config.hintedCardId === card.id;
          const isHovered = config.interactive && isLegal && this.hoveredDummyCardId === card.id;

          const visual: CardVisualState = !config.interactive
            ? 'normal'
            : isSelected
              ? 'selected'
              : isHinted
                ? 'hint'
                : isLegal
                  ? 'playable'
                  : 'muted';

          const holder = new THREE.Group();
          const shadowMat = new THREE.MeshBasicMaterial({
            color: 0x06100a,
            transparent: true,
            opacity: isSelected || isHovered ? 0.4 : 0.28,
            depthWrite: false,
          });
          const shadowMesh = new THREE.Mesh(this.dummyCardGeo, shadowMat);
          shadowMesh.position.set(0.0025, -0.0003, 0.0035);
          holder.add(shadowMesh);

          const faceMat = new THREE.MeshBasicMaterial({
            map: this.getTexture(card, visual),
            transparent: true,
            toneMapped: false,
          });
          const faceMesh = new THREE.Mesh(this.dummyCardGeo, faceMat);
          faceMesh.userData = {
            seat: 'N' as Seat,
            cardId: card.id,
            legal: config.interactive && isLegal,
          };
          holder.add(faceMesh);
          this.dummyHitMeshes.push(faceMesh);

          const zPos = -outerEdge + halfLong + i * step;
          const baseY = FELT_Y + 0.001 + zStackIdx * 0.00045;
          const popUp = isSelected || isHovered || isHinted;

          holder.position.set(xPos, popUp ? baseY + 0.022 : baseY, popUp ? zPos + 0.012 : zPos);
          if (popUp) holder.scale.setScalar(1.07);
          this.dummyGroup.add(holder);
        }
      }
      return;
    }

    // East or West Dummy: 4 rotated-90-degree suit rows laid along the East/West edge of the green felt
    const rowPitch = 0.146;
    const totalSpanZ = (groups.length - 1) * rowPitch;
    const startZ = -totalSpanZ / 2;
    const dir = config.seat === 'W' ? 1 : -1;
    // West (+PI/2) puts top edge on Left; East (-PI/2) puts top edge on Right
    const rotY = config.seat === 'W' ? Math.PI / 2 : -Math.PI / 2;

    for (let row = 0; row < groups.length; row++) {
      const suitCards = groups[row]!;
      const zPos = startZ + row * rowPitch;
      const step =
        suitCards.length <= 1
          ? 0
          : Math.min(0.041, 0.175 / (suitCards.length - 1));

      for (let i = 0; i < suitCards.length; i++) {
        const card = suitCards[i]!;
        zStackIdx++;
        const holder = new THREE.Group();

        const shadowMat = new THREE.MeshBasicMaterial({
          color: 0x06100a,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        });
        const shadowMesh = new THREE.Mesh(this.dummyCardGeo, shadowMat);
        shadowMesh.position.set(0.0025 * dir, -0.0003, 0.003);
        holder.add(shadowMesh);

        const faceMat = new THREE.MeshBasicMaterial({
          map: this.getTexture(card, 'normal'),
          transparent: true,
          toneMapped: false,
        });
        const faceMesh = new THREE.Mesh(this.dummyCardGeo, faceMat);
        holder.add(faceMesh);

        const xPos =
          config.seat === 'W'
            ? -outerEdge + halfLong + i * step
            : outerEdge - halfLong - i * step;

        holder.position.set(xPos, FELT_Y + 0.001 + zStackIdx * 0.0004, zPos);
        holder.rotation.y = rotY;
        this.dummyGroup.add(holder);
      }
    }
    void cardShort;
  }

  private raycastDummyCard(clientX: number, clientY: number): { seat: Seat; cardId: string; legal: boolean } | null {
    if (!this.dummyConfig?.interactive || this.dummyHitMeshes.length === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.dummyHitMeshes, false);
    if (hits.length === 0) return null;
    const top = hits[0]!.object.userData as { seat?: Seat; cardId?: string; legal?: boolean };
    if (!top.seat || !top.cardId) return null;
    return { seat: top.seat, cardId: top.cardId, legal: Boolean(top.legal) };
  }

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || !this.dummyConfig?.interactive) return;
    const hit = this.raycastDummyCard(e.clientX, e.clientY);
    const nextHover = hit && hit.legal ? hit.cardId : null;
    this.canvas.style.cursor = nextHover ? 'pointer' : 'default';
    if (nextHover !== this.hoveredDummyCardId) {
      this.hoveredDummyCardId = nextHover;
      this.setDummyHand(this.dummyConfig);
    }
  };

  private handleCanvasPointerUp = (e: PointerEvent): void => {
    if (!this.dummyConfig?.interactive || !this.onDummyCardTap) return;
    const hit = this.raycastDummyCard(e.clientX, e.clientY);
    if (!hit || !hit.legal) return;
    this.onDummyCardTap(hit.seat, hit.cardId, e.pointerType === 'touch');
  };

  private disposeCardGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  playCardToTable(seat: Seat, card: Card): void {
    this.stackCounter++;
    const cardHolder = new THREE.Group();

    const dummySeat = this.dummyConfig?.seat ?? null;
    const hasEdgeDummy = dummySeat !== null;
    const trickCenterX =
      dummySeat === 'W' ? 0.155 : dummySeat === 'E' ? -0.155 : 0;
    const trickCenterZ = dummySeat === 'N' ? 0.16 : 0;
    const trickScale = hasEdgeDummy ? 0.85 : 1;
    const spreadScale = hasEdgeDummy ? 0.76 : 1;

    // Subtle soft shadow plane directly beneath the card so it sits naturally on the 3D felt
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x07120c,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(this.cardGeo, shadowMat);
    shadowMesh.position.set(0.004, -0.0006, 0.005);
    cardHolder.add(shadowMesh);

    // Crisp un-washed card face matching the hand cards in font weight, color, and contrast
    const faceMat = new THREE.MeshBasicMaterial({
      map: this.getTexture(card),
      transparent: true,
      toneMapped: false,
    });
    const faceMesh = new THREE.Mesh(this.cardGeo, faceMat);
    cardHolder.add(faceMesh);
    cardHolder.scale.setScalar(trickScale);

    const startPos = SEAT_ORIGINS[seat].clone();
    const jitterX = (Math.random() - 0.5) * 0.01;
    const jitterZ = (Math.random() - 0.5) * 0.01;
    const baseTarget = SEAT_TARGETS[seat];
    const endPos = new THREE.Vector3(
      trickCenterX + baseTarget.x * spreadScale + jitterX,
      FELT_Y + 0.007 + this.stackCounter * 0.0018,
      trickCenterZ + baseTarget.z * spreadScale + jitterZ,
    );

    // Keep all played cards upright toward Mum (with just a tiny organic tilt) for instant readability!
    const endRotY = SEAT_ROT_Y[seat] + (Math.random() - 0.5) * 0.09;
    cardHolder.position.copy(startPos);
    cardHolder.rotation.y = endRotY;

    this.cardGroup.add(cardHolder);
    this.activeAnims.push({
      mesh: cardHolder,
      seat,
      startPos,
      endPos,
      startRotZ: endRotY + 0.1,
      endRotZ: endRotY,
      t: 0,
      duration: this.playFlightDuration,
    });
  }

  sweepTrickToWinner(winner: Seat): void {
    const target = SEAT_ORIGINS[winner].clone();
    target.y = FELT_Y + 0.025;
    for (const anim of this.activeAnims) {
      anim.startPos = anim.mesh.position.clone();
      anim.endPos = target.clone();
      anim.t = 0;
      anim.duration = this.sweepDuration;
      anim.sweeping = true;
    }
  }

  clearTableCards(): void {
    for (const anim of this.activeAnims) {
      this.cardGroup.remove(anim.mesh);
      this.disposeCardGroup(anim.mesh);
    }
    this.activeAnims = [];
    this.stackCounter = 0;
  }

  /**
   * Frames the top-down 3D playing surface strictly inside the open screen rectangle
   * between Dummy/HUD and South's hand so cards never overlap the 3D table!
   */
  setPlayViewport(rect: { top: number; bottom: number; left: number; right: number } | null): void {
    this.playRect = rect;
    this.recomputeTopDownFraming();
  }

  private recomputeTopDownFraming(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));

    // Tighter framing on desktop/laptop so the green baize fills the viewport richly!
    const isLandscape = aspect >= 1.05;
    const tableSpan = isLandscape ? 0.96 : 1.06;

    if (this.playRect && this.playRect.bottom - this.playRect.top > 80) {
      const arenaH = this.playRect.bottom - this.playRect.top;
      const arenaW = Math.max(140, this.playRect.right - this.playRect.left);
      const arenaFracH = Math.max(0.28, arenaH / h);
      const arenaFracW = Math.max(0.32, arenaW / w);

      // Fit tableSpan cleanly inside BOTH arenaH and arenaW
      const needWorldHFromHeight = tableSpan / arenaFracH;
      const needWorldHFromWidth = tableSpan / (arenaFracW * aspect);
      const visibleWorldH = Math.max(needWorldHFromHeight, needWorldHFromWidth);
      const visibleWorldW = visibleWorldH * aspect;

      const dist = visibleWorldH / (2 * tanHalfFov);
      const arenaCenterX = (this.playRect.left + this.playRect.right) / 2;
      const arenaCenterY = (this.playRect.top + this.playRect.bottom) / 2;
      const ndcOffsetX = (arenaCenterX - w / 2) / w;
      const ndcOffsetY = (arenaCenterY - h / 2) / h;

      // Center the 3D playing table in BOTH X and Y inside the open felt window
      const xCenter = -ndcOffsetX * visibleWorldW;
      const zCenter = -ndcOffsetY * visibleWorldH;

      this.targetTopPos.set(xCenter, FELT_Y + dist, zCenter + 0.02);
      this.targetTopLook.set(xCenter, FELT_Y, zCenter);
      return;
    }

    // Fallback when menu/summary is active
    const dist = Math.max(1.15, (tableSpan / Math.min(1, aspect)) / (2 * tanHalfFov));
    this.targetTopPos.set(0, FELT_Y + dist, 0.04);
    this.targetTopLook.set(0, FELT_Y, 0);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.recomputeTopDownFraming();
  };

  private loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());

    // Smoothly track updated arena bounds (e.g. when Dummy opens or screen resizes)
    const follow = 1 - Math.exp(-dt * 8);
    this.topPos.lerp(this.targetTopPos, follow);
    this.topLook.lerp(this.targetTopLook, follow);

    // Gentle orbit motion
    this.orbitAngle += dt * 0.16;
    const targetBlend = this.mode === 'topdown' ? 1 : 0;
    const speed = 2.6;
    if (this.camBlend < targetBlend) {
      this.camBlend = Math.min(1, this.camBlend + dt * speed);
    } else if (this.camBlend > targetBlend) {
      this.camBlend = Math.max(0, this.camBlend - dt * speed);
    }

    // Smoothstep ease
    const s = this.camBlend * this.camBlend * (3 - 2 * this.camBlend);

    const orbitRadius = this.camera.aspect < 0.85 ? 2.65 : 2.15;
    this.orbitPos.set(
      Math.cos(this.orbitAngle) * orbitRadius,
      1.68,
      Math.sin(this.orbitAngle) * orbitRadius,
    );

    this.camera.position.lerpVectors(this.orbitPos, this.topPos, s);
    this.curLook.lerpVectors(this.orbitLook, this.topLook, s);
    this.camera.lookAt(this.curLook);

    // Animate 3D cards sliding onto felt or sweeping to winner
    const remaining: ActiveCardAnim[] = [];
    for (const anim of this.activeAnims) {
      if (anim.t < 1) {
        anim.t = Math.min(1, anim.t + dt / anim.duration);
        const e = 1 - Math.pow(1 - anim.t, 3);
        anim.mesh.position.lerpVectors(anim.startPos, anim.endPos, e);
        // Gentle arc lift during flight
        anim.mesh.position.y += Math.sin(anim.t * Math.PI) * (anim.sweeping ? 0.025 : 0.035);
        anim.mesh.rotation.y = THREE.MathUtils.lerp(anim.startRotZ, anim.endRotZ, e);
      }
      if (anim.sweeping && anim.t >= 1) {
        this.cardGroup.remove(anim.mesh);
        this.disposeCardGroup(anim.mesh);
      } else {
        remaining.push(anim);
      }
    }
    this.activeAnims = remaining;

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvas.removeEventListener('pointerup', this.handleCanvasPointerUp);
    this.clearTableCards();
    this.clearDummyMeshes();
    for (const tex of this.textureCache.values()) tex.dispose();
    this.cardGeo.dispose();
    this.dummyCardGeo.dispose();
    this.renderer.dispose();
  }
}
