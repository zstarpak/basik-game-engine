/**
 * GameRuntime: plays a deep copy of a Project, frame by frame.
 *
 * Every event's BASIC runs in the instance's own BasicSession (a "runner"), so an event that
 * waits (DELAY, WAITFRAME, PLAY) only holds up that instance. All runners share the global
 * variables and one Game Screen. SPAWN, DESTROY and GOSCENE are deferred until the running
 * event returns, so sessions never nest.
 */
import { BasicError, BasicSession, MapVariableStore, MemoryFileStore, TextOutput, type CompiledScript, type FileStore, type Host, type NamespaceHandler, type SoundHost, type Value } from '../basic';
import { parsePlay, newPlayState } from '../basic/sound/play';
import { generateEvent, lineOfRow, scriptId, type GeneratedScript } from './codegen';
import { engineExtensions, type EngineHost } from './engine-api';
import type { GameEvent, GameObject, Project, Scene, Sprite } from './project';
import type { FrameView } from './render';

export const RUNNER_BUDGET = 5000;
const MAX_QUEUE = 8;
const MAX_DEFERRED = 2000;
const ILLEGAL = 5;
const MISMATCH = 13;

export interface Instance {
  readonly id: number;
  /** The scene placement it came from (null for spawned instances). */
  readonly placedId: string | null;
  readonly object: GameObject;
  readonly sprite: Sprite | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  frame: number;
  visible: boolean;
  /** Custom properties by upper-case name ("HP", "LABEL$"). */
  readonly props: Map<string, Value>;
  destroyed: boolean;
  outside: boolean;
  /** Timer event id -> frame it fires next. */
  readonly timers: Map<string, number>;
  runner: Runner | null;
}

interface Job {
  readonly event: GameEvent;
  readonly script: CompiledScript;
  readonly other: Instance | null;
}

interface Runner {
  readonly session: BasicSession;
  queue: Job[];
  job: Job | null;
  /** DELAY: the frame the current event continues. */
  waitUntil: number;
}

export interface RuntimeProblem {
  readonly message: string;
  readonly objectId: string;
  readonly eventId: string;
  readonly instanceId: number;
  readonly line: number | null;
  /** Action index in the event, or -1. */
  readonly actionIndex: number;
}

export interface Bubble {
  readonly instanceId: number;
  readonly text: string;
  readonly until: number;
}

export interface RuntimeOptions {
  /** Start in this scene instead of the project's start scene (the editor's preview). */
  readonly sceneId?: string;
  readonly sound?: SoundHost;
  readonly seed?: number;
  /** Data files for OPEN / PRINT # / INPUT # in game BASIC. Defaults to a fresh in-memory store. */
  readonly files?: FileStore;
}

export type RuntimeStatus = 'running' | 'paused' | 'error';

/** Halloween midnight, so TIMER counts game seconds from 0. */
const EPOCH = new Date(2026, 9, 31, 0, 0, 0).getTime();

export class GameRuntime implements EngineHost {
  readonly project: Project;
  readonly screen: TextOutput;
  readonly vars = new MapVariableStore();
  instances: Instance[] = [];
  scene: Scene;
  frame = 0;
  status: RuntimeStatus = 'running';
  problem: RuntimeProblem | null = null;
  bubbles: Bubble[] = [];
  cameraX = 0;
  cameraY = 0;
  mouse = { x: 0, y: 0 };

  private readonly host: Host;
  private readonly scripts = new Map<string, { script: CompiledScript; gen: GeneratedScript }>();
  private readonly seed: number;
  private nextId = 1;
  private current: Instance | null = null;
  private currentOther: Instance | null = null;
  private readonly held = new Set<string>();
  private pendingHits = new Set<string>();
  private hits = new Set<string>();
  private clicks: { x: number; y: number }[] = [];
  private deferred: { inst: Instance; type: 'create' | 'destroy' | 'sceneStart' }[] = [];
  private pendingScene: Scene | null = null;
  private readonly sound: SoundHost | undefined;

  constructor(project: Project, opts: RuntimeOptions = {}) {
    this.project = structuredClone(project);
    this.sound = opts.sound;
    this.seed = opts.seed ?? 1;
    this.screen = new TextOutput(undefined, () => {});
    this.screen.setMode(this.project.settings.screen);
    this.screen.setKeyBar(false);
    this.host = {
      clock: { now: () => new Date(EPOCH + (this.frame * 1000) / this.fps()) },
      sound: this.sound,
      files: opts.files ?? new MemoryFileStore(),
      namespaces: this.namespaces(),
      extensions: engineExtensions(this),
    };
    // Compile every event once; compiled blocks run on any runner.
    const compiler = new BasicSession({ host: this.host, vars: this.vars, screen: this.screen, printErrors: false });
    for (const o of this.project.objects) {
      for (const e of o.events) {
        const gen = generateEvent(this.project, e);
        this.scripts.set(scriptId(o.id, e.id), { script: compiler.loadScript(scriptId(o.id, e.id), gen.text), gen });
      }
    }
    for (const g of this.project.globals) {
      if (g.type === 'str') this.vars.setScalar(`${g.name.toUpperCase()}$`, { t: 'str', s: g.initial.slice(0, 255) });
      else this.vars.setScalar(`${g.name.toUpperCase()}!`, { t: 'sng', n: Math.fround(Number(g.initial) || 0) });
    }
    const start =
      this.project.scenes.find((s) => s.id === opts.sceneId) ??
      this.project.scenes.find((s) => s.id === this.project.startSceneId) ??
      this.project.scenes[0]!;
    this.scene = start;
    this.loadScene(start);
  }

  // ------------------------------------------------------------------ input

  keyDownEvent(key: string): void {
    if (!this.held.has(key)) this.pendingHits.add(key);
    this.held.add(key);
  }

  keyUpEvent(key: string): void {
    this.held.delete(key);
  }

  click(x: number, y: number): void {
    this.clicks.push({ x, y });
  }

  // ------------------------------------------------------------------ frames

  /** Run one frame. Does nothing unless running. */
  step(): void {
    if (this.status !== 'running') return;
    this.frame++;
    this.hits = this.pendingHits;
    this.pendingHits = new Set();
    this.bubbles = this.bubbles.filter((b) => b.until > this.frame);

    // Events that are still waiting or ran out of budget continue first.
    for (const inst of this.snapshot()) if (inst.runner?.job) this.runRunner(inst);

    for (const inst of this.snapshot()) {
      for (const e of inst.object.events) {
        if (e.type !== 'timer') continue;
        const at = inst.timers.get(e.id);
        if (at !== undefined && this.frame >= at) {
          inst.timers.set(e.id, this.frame + this.timerFrames(e));
          this.dispatch(inst, e, null);
        }
      }
    }
    for (const inst of this.snapshot()) {
      for (const e of inst.object.events) {
        if ((e.type === 'keyDown' && this.held.has(e.param)) || (e.type === 'keyPressed' && this.hits.has(e.param))) this.dispatch(inst, e, null);
      }
    }
    for (const c of this.clicks) {
      const hit = [...this.live()].reverse().find((i) => i.visible && i.sprite && this.contains(i, c.x + this.cameraX, c.y + this.cameraY));
      if (hit) this.fire(hit, 'click', null);
    }
    this.clicks = [];
    for (const inst of this.snapshot()) this.fire(inst, 'tick', null);

    for (const inst of this.live()) {
      inst.x += inst.vx;
      inst.y += inst.vy;
    }
    this.collisions();
    for (const inst of this.snapshot()) {
      const outside = this.isOutside(inst);
      if (outside && !inst.outside) this.fire(inst, 'outOfScreen', null);
      inst.outside = outside;
    }
    this.flushDeferred();
    this.instances = this.instances.filter((i) => !i.destroyed);
    // (status can change to 'error' while the frame runs.)
    if (this.pendingScene && (this.status as RuntimeStatus) !== 'error') {
      const next = this.pendingScene;
      this.pendingScene = null;
      this.loadScene(next);
    }
  }

  pause(): void {
    if (this.status === 'running') this.status = 'paused';
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'running';
  }

  stop(): void {
    this.status = 'paused';
    this.sound?.stop();
  }

  /** Instances that are not destroyed, in creation order. */
  live(): Instance[] {
    return this.instances.filter((i) => !i.destroyed);
  }

  private snapshot(): Instance[] {
    return this.status === 'error' ? [] : this.live();
  }

  // ------------------------------------------------------------------ scenes and instances

  private loadScene(scene: Scene): void {
    for (const i of this.instances) i.destroyed = true;
    this.instances = [];
    this.deferred = [];
    this.bubbles = [];
    this.cameraX = this.cameraY = 0;
    this.scene = scene;
    const g = this.screen.gfx!;
    g.setBackground(scene.background);
    this.screen.cls();
    const created = scene.instances.map((p) => this.makeInstance(p.objectId, p.x, p.y, p.overrides, p.id)).filter((i): i is Instance => i !== null);
    for (const i of created) this.deferred.push({ inst: i, type: 'create' });
    for (const i of created) this.deferred.push({ inst: i, type: 'sceneStart' });
    this.flushDeferred();
  }

  private makeInstance(objectId: string, x: number, y: number, overrides: Readonly<Record<string, string>> = {}, placedId: string | null = null): Instance | null {
    const object = this.project.objects.find((o) => o.id === objectId);
    if (!object) return null;
    const props = new Map<string, Value>();
    for (const d of object.props) {
      const raw = overrides[d.name] ?? d.initial;
      const key = d.name.toUpperCase() + (d.type === 'str' ? '$' : '');
      props.set(key, d.type === 'str' ? { t: 'str', s: raw.slice(0, 255) } : { t: 'sng', n: Math.fround(Number(raw) || 0) });
    }
    const inst: Instance = {
      id: this.nextId++,
      placedId,
      object,
      sprite: this.project.sprites.find((s) => s.id === object.spriteId) ?? null,
      x,
      y,
      vx: 0,
      vy: 0,
      frame: 0,
      visible: true,
      props,
      destroyed: false,
      outside: false,
      timers: new Map(),
      runner: null,
    };
    for (const e of object.events) if (e.type === 'timer') inst.timers.set(e.id, this.frame + this.timerFrames(e));
    this.instances.push(inst);
    inst.outside = this.isOutside(inst);
    return inst;
  }

  private timerFrames(e: GameEvent): number {
    return Math.max(1, Math.round((Number(e.param) || 1) * this.fps()));
  }

  private flushDeferred(): void {
    for (let n = 0; this.deferred.length > 0 && n < MAX_DEFERRED; n++) {
      const { inst, type } = this.deferred.shift()!;
      if (type !== 'destroy' && inst.destroyed) continue;
      this.fire(inst, type, null);
    }
  }

  // ------------------------------------------------------------------ events

  private fire(inst: Instance, type: GameEvent['type'], other: Instance | null): void {
    for (const e of inst.object.events) if (e.type === type) this.dispatch(inst, e, other);
  }

  private dispatch(inst: Instance, event: GameEvent, other: Instance | null): void {
    if (this.status === 'error') return;
    if (inst.destroyed && event.type !== 'destroy') return;
    const entry = this.scripts.get(scriptId(inst.object.id, event.id));
    if (!entry) return;
    const runner = (inst.runner ??= this.makeRunner(inst));
    if (runner.job) {
      // Busy (waiting, or out of budget this frame): Ticks are skipped, other events queue.
      if (event.type !== 'tick' && runner.queue.length < MAX_QUEUE) runner.queue.push({ event, script: entry.script, other });
      return;
    }
    runner.queue.push({ event, script: entry.script, other });
    this.runRunner(inst);
  }

  private makeRunner(inst: Instance): Runner {
    const session = new BasicSession({
      host: this.host,
      vars: this.vars,
      screen: this.screen,
      printErrors: false,
      seed: (this.seed * 7919 + inst.id * 104729) % 16777216,
    });
    return { session, queue: [], job: null, waitUntil: 0 };
  }

  /** Run the instance's events until one waits, uses up the frame budget, or the queue is empty. */
  private runRunner(inst: Instance): void {
    const r = inst.runner!;
    const startCount = r.session.statementCount;
    for (;;) {
      if (this.status === 'error') return;
      if (!r.job) {
        const next = r.queue.shift();
        if (!next) return;
        r.job = next;
        r.session.runScript(next.script);
      }
      const used = r.session.statementCount - startCount;
      if (used >= RUNNER_BUDGET) return;
      this.current = inst;
      this.currentOther = r.job.other;
      const result = r.session.step(RUNNER_BUDGET - used);
      this.current = null;
      this.currentOther = null;
      const job = r.job;
      if (result.status === 'ended') {
        r.job = null;
      } else if (result.status === 'error' || result.status === 'stopped') {
        r.job = null;
        const line = result.status === 'error' ? result.line : result.line;
        const message = result.status === 'error' ? result.message : 'Break';
        this.fail(inst, job.event, line, line === null ? message : `${message} in ${line}`);
        return;
      } else {
        return; // running (budget used) or yield: continue next frame
      }
      this.flushDeferred();
    }
  }

  private fail(inst: Instance, event: GameEvent, line: number | null, message: string): void {
    const gen = this.scripts.get(scriptId(inst.object.id, event.id))?.gen;
    const row = line === null ? -1 : line / 10 - 1;
    this.problem = {
      message: `${inst.object.name} › ${event.type}: ${message}`,
      objectId: inst.object.id,
      eventId: event.id,
      instanceId: inst.id,
      line,
      actionIndex: gen && row >= 0 ? (gen.rows[row] ?? -1) : -1,
    };
    this.status = 'error';
    this.sound?.stop();
  }

  /** Generated BASIC of an event, as the runtime compiled it. */
  scriptFor(objectId: string, eventId: string): GeneratedScript | undefined {
    return this.scripts.get(scriptId(objectId, eventId))?.gen;
  }

  // ------------------------------------------------------------------ collisions

  private rect(i: Instance) {
    const w = i.sprite?.width ?? 0;
    const h = i.sprite?.height ?? 0;
    return { x0: i.x, y0: i.y, x1: i.x + w, y1: i.y + h, w, h };
  }

  private contains(i: Instance, x: number, y: number): boolean {
    const r = this.rect(i);
    return x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  }

  private isOutside(i: Instance): boolean {
    const r = this.rect(i);
    if (r.w === 0) return false;
    return r.x1 <= 0 || r.y1 <= 0 || r.x0 >= this.scene.width || r.y0 >= this.scene.height;
  }

  /** Pairs of live instances whose sprite rectangles overlap. */
  overlappingPairs(): [Instance, Instance][] {
    const list = this.live().filter((i) => i.sprite);
    const pairs: [Instance, Instance][] = [];
    for (let a = 0; a < list.length; a++) {
      const ra = this.rect(list[a]!);
      for (let b = a + 1; b < list.length; b++) {
        const rb = this.rect(list[b]!);
        if (ra.x0 < rb.x1 && rb.x0 < ra.x1 && ra.y0 < rb.y1 && rb.y0 < ra.y1) pairs.push([list[a]!, list[b]!]);
      }
    }
    return pairs;
  }

  private collisions(): void {
    for (const [a, b] of this.overlappingPairs()) {
      for (const [self, other] of [[a, b], [b, a]] as const) {
        if (self.destroyed || other.destroyed) continue;
        for (const e of self.object.events) if (e.type === 'collision' && e.param === other.object.id) this.dispatch(self, e, other);
      }
    }
  }

  // ------------------------------------------------------------------ BASIC namespaces

  private namespaces(): Record<string, NamespaceHandler> {
    const ns: Record<string, NamespaceHandler> = {
      'SELF.': this.handler(() => this.current),
      'OTHER.': this.handler(() => this.currentOther),
    };
    for (const o of this.project.objects) {
      const upper = o.name.toUpperCase();
      ns[`${upper}.`] = this.handler(() => this.live().find((i) => i.object.id === o.id) ?? null);
    }
    return ns;
  }

  private handler(target: () => Instance | null): NamespaceHandler {
    return {
      get: (full) => {
        const inst = target();
        if (!inst) return { error: ILLEGAL };
        return readProp(inst, full.slice(full.indexOf('.') + 1));
      },
      set: (full, value) => {
        const inst = target();
        if (!inst) return { error: ILLEGAL };
        return writeProp(inst, full.slice(full.indexOf('.') + 1), value);
      },
    };
  }

  // ------------------------------------------------------------------ EngineHost

  private objectByName(name: string): GameObject {
    const upper = name.trim().toUpperCase();
    const o = this.project.objects.find((x) => x.name.toUpperCase() === upper);
    if (!o) throw new BasicError(ILLEGAL);
    return o;
  }

  private byId(id: number): Instance {
    const i = this.live().find((x) => x.id === Math.round(id));
    if (!i) throw new BasicError(ILLEGAL);
    return i;
  }

  spawn(objectName: string, x: number, y: number): void {
    const inst = this.makeInstance(this.objectByName(objectName).id, x, y);
    if (inst) this.deferred.push({ inst, type: 'create' });
  }

  destroy(id: number | null): void {
    const inst = id === null ? this.current : this.live().find((x) => x.id === Math.round(id));
    if (!inst || inst.destroyed) return;
    inst.destroyed = true;
    this.deferred.push({ inst, type: 'destroy' });
  }

  goScene(sceneName: string): void {
    const upper = sceneName.trim().toUpperCase();
    const s = this.project.scenes.find((x) => x.name.toUpperCase() === upper);
    if (!s) throw new BasicError(ILLEGAL);
    this.pendingScene = s;
  }

  soundFx(soundName: string): void {
    const upper = soundName.trim().toUpperCase();
    const s = this.project.sounds.find((x) => x.name.toUpperCase() === upper);
    if (!s) throw new BasicError(ILLEGAL);
    if (!this.sound) return;
    for (const note of parsePlay(s.play, newPlayState())) {
      if (note.freq === 0) this.sound.rest(note.seconds);
      else this.sound.tone(note.freq, note.seconds);
    }
  }

  say(text: string, seconds: number): void {
    if (!this.current) return;
    const id = this.current.id;
    this.bubbles = this.bubbles.filter((b) => b.instanceId !== id);
    this.bubbles.push({ instanceId: id, text: text.slice(0, 40), until: this.frame + Math.max(1, Math.round(seconds * this.fps())) });
  }

  delay(seconds: number, resumed: boolean): boolean {
    const r = this.current?.runner;
    if (!r) return false;
    if (!resumed) {
      r.waitUntil = this.frame + Math.max(1, Math.round(seconds * this.fps()));
      return true;
    }
    return this.frame < r.waitUntil;
  }

  camera(x: number, y: number): void {
    this.cameraX = Math.round(x);
    this.cameraY = Math.round(y);
  }

  keyDown(key: string): boolean {
    return this.held.has(key);
  }

  keyHit(key: string): boolean {
    return this.hits.has(key);
  }

  count(objectName: string): number {
    const o = this.objectByName(objectName);
    return this.live().filter((i) => i.object.id === o.id).length;
  }

  nearest(objectName: string): number {
    const o = this.objectByName(objectName);
    const self = this.current;
    let best: Instance | null = null;
    let bestD = Infinity;
    for (const i of this.live()) {
      if (i.object.id !== o.id || i === self) continue;
      const d = self ? centreDistance(self, i) : 0;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best?.id ?? 0;
  }

  dist(a: number, b: number): number {
    return centreDistance(this.byId(a), this.byId(b));
  }

  mouseX(): number {
    return this.mouse.x;
  }

  mouseY(): number {
    return this.mouse.y;
  }

  fps(): number {
    return Math.max(1, Math.min(60, this.project.settings.fps));
  }

  /** What to draw this frame. */
  frameView(): FrameView {
    const g = this.screen.gfx!;
    const live = this.live();
    const items = live.filter((i) => i.visible).map((i) => ({ sprite: i.sprite, frame: i.frame, x: i.x, y: i.y }));
    const bubbles = this.bubbles.flatMap((b) => {
      const i = live.find((x) => x.id === b.instanceId);
      return i ? [{ x: i.x + (i.sprite?.width ?? 0) / 2, y: i.y - 1, text: b.text }] : [];
    });
    return { width: g.width, height: g.height, gfx: g, background: this.scene.background, items, cameraX: this.cameraX, cameraY: this.cameraY, bubbles };
  }

  /** Build a console session that can read and change the running game. */
  consoleSession(onPrint: (text: string) => void): BasicSession {
    return new BasicSession({ host: this.host, vars: this.vars, onPrint });
  }

  /**
   * Run `fn` (a console statement) with SELF. meaning the live instance that came from the
   * placement `placedId`, or nothing. Never called while a frame is running.
   */
  withConsoleSelf<T>(placedId: string | null, fn: () => T): T {
    const prev = this.current;
    this.current = placedId ? (this.live().find((i) => i.placedId === placedId) ?? null) : null;
    try {
      return fn();
    } finally {
      this.current = prev;
    }
  }

  instanceProps(inst: Instance): [string, Value][] {
    return [
      ['ID', { t: 'sng', n: inst.id }],
      ['X', { t: 'sng', n: inst.x }],
      ['Y', { t: 'sng', n: inst.y }],
      ['VX', { t: 'sng', n: inst.vx }],
      ['VY', { t: 'sng', n: inst.vy }],
      ['FRAME', { t: 'sng', n: inst.frame }],
      ['VISIBLE', { t: 'int', n: inst.visible ? -1 : 0 }],
      ...inst.props,
    ];
  }
}

function centreDistance(a: Instance, b: Instance): number {
  const ca = { x: a.x + (a.sprite?.width ?? 0) / 2, y: a.y + (a.sprite?.height ?? 0) / 2 };
  const cb = { x: b.x + (b.sprite?.width ?? 0) / 2, y: b.y + (b.sprite?.height ?? 0) / 2 };
  return Math.hypot(ca.x - cb.x, ca.y - cb.y);
}

const BUILT_IN = new Set(['X', 'Y', 'VX', 'VY', 'FRAME', 'VISIBLE', 'ID', 'W', 'H']);

/** `prop` is the part after the dot, with its suffix: "X", "HP%", "NAME$". */
function readProp(inst: Instance, prop: string): Value | { error: number } {
  const isStr = prop.endsWith('$');
  const base = prop.replace(/[$%!#]$/, '');
  if (base === 'NAME') return isStr ? { t: 'str', s: inst.object.name.toUpperCase() } : { error: MISMATCH };
  if (BUILT_IN.has(base)) {
    if (isStr) return { error: MISMATCH };
    const n =
      base === 'X' ? inst.x : base === 'Y' ? inst.y : base === 'VX' ? inst.vx : base === 'VY' ? inst.vy : base === 'FRAME' ? inst.frame
      : base === 'VISIBLE' ? (inst.visible ? -1 : 0) : base === 'ID' ? inst.id : base === 'W' ? (inst.sprite?.width ?? 0) : (inst.sprite?.height ?? 0);
    return { t: 'sng', n: Math.fround(n) };
  }
  const v = inst.props.get(base + (isStr ? '$' : ''));
  if (v) return v;
  return isStr ? { t: 'str', s: '' } : { t: 'sng', n: 0 };
}

function writeProp(inst: Instance, prop: string, value: Value): { error: number } | void {
  const isStr = prop.endsWith('$');
  const base = prop.replace(/[$%!#]$/, '');
  if (isStr !== (value.t === 'str')) return { error: MISMATCH };
  if (base === 'NAME' || base === 'ID' || base === 'W' || base === 'H') return { error: ILLEGAL };
  if (value.t !== 'str' && BUILT_IN.has(base)) {
    const n = value.n;
    if (base === 'X') inst.x = n;
    else if (base === 'Y') inst.y = n;
    else if (base === 'VX') inst.vx = n;
    else if (base === 'VY') inst.vy = n;
    else if (base === 'FRAME') inst.frame = n;
    else inst.visible = n !== 0;
    return;
  }
  inst.props.set(base + (isStr ? '$' : ''), value.t === 'str' ? value : { t: 'sng', n: Math.fround(value.n) });
}

export { lineOfRow };
