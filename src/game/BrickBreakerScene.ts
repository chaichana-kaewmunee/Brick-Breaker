import Phaser from 'phaser';
import { ArcadeAudio } from './ArcadeAudio';
import { isE2ETestMode } from './e2eMode';
import { LEVELS } from './levels';
import { POWER_UP_PRESENTATION, type PowerUpType, type TimedPowerUpType } from './powerUps';
import {
  createGameState,
  GAME_HEIGHT,
  GAME_WIDTH,
  getActivePowerUps,
  MAX_REPLAY_SEGMENTS,
  MAX_REPLAY_TICKS,
  SIMULATION_STEP_MS,
  stepGame,
  type ReplayInput,
  type ReplaySegment,
  type SimulationEvent,
  type SimulationState,
} from './simulation';

export { GAME_HEIGHT, GAME_WIDTH } from './simulation';

const PADDLE_Y = 548;
const PADDLE_HEIGHT = 16;
const PADDLE_WIDTH = 124;
const WIDE_PADDLE_WIDTH = 186;
const POWER_UP_TINTS: Record<PowerUpType, number> = {
  wide: 0x54f1d2,
  slow: 0x9e9bff,
  life: 0xff7189,
  double: 0xffd166,
};

export type GameStatus = SimulationState['status'];

export interface GameSnapshot {
  status: GameStatus;
  score: number;
  lives: number;
  level: number;
  maxLevel: number;
  activePowerUps: TimedPowerUpType[];
}

export interface GameSession {
  id: string;
  seed: number;
}

export interface GameDebugState {
  sessionId: string | null;
  seed: number | null;
  status: GameStatus;
  score: number;
  lives: number;
  level: number;
  paddleX: number;
  ballX: number;
  ballY: number;
  ballVelocityX: number;
  ballVelocityY: number;
  widePaddle: boolean;
}

export interface FinishedRun {
  sessionId: string;
  replay: ReplaySegment[] | null;
}

export class BrickBreakerScene extends Phaser.Scene {
  private paddle!: Phaser.GameObjects.Rectangle;
  private ball!: Phaser.GameObjects.Arc;
  private particles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<'a' | 'd', Phaser.Input.Keyboard.Key>;
  private readonly brickObjects = new Map<string, Phaser.GameObjects.Rectangle>();
  private readonly powerUpObjects = new Map<number, Phaser.GameObjects.Text>();
  private readonly audio = new ArcadeAudio();
  private state = createGameState(0);
  private sessionId: string | null = null;
  private sessionSeed: number | null = null;
  private pointerTargetX: number | null = null;
  private launchPending = false;
  private advanceLevelPending = false;
  private accumulator = 0;
  private replayTicks = 0;
  private replayOverflow = false;
  private replay: ReplaySegment[] = [];

  constructor() {
    super('BrickBreaker');
  }

  create() {
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = {
      a: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      d: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };

    this.createParticles();
    this.add.rectangle(480, 300, GAME_WIDTH, GAME_HEIGHT, 0x0d1328);
    this.paddle = this.add.rectangle(480, PADDLE_Y, PADDLE_WIDTH, PADDLE_HEIGHT, 0x54f1d2);
    this.ball = this.add.circle(480, PADDLE_Y - 22, 9, 0xffd166);
    this.syncBricks();

    this.input.keyboard!.on('keydown-SPACE', this.queueLaunch, this);
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.game.events.on('launch', this.queueLaunch, this);
    this.game.events.on('advance-level', this.queueAdvanceLevel, this);
    this.game.events.on('set-muted', this.audio.setMuted, this.audio);
    this.game.events.on('set-session', this.setSession, this);
    if (isE2ETestMode) {
      this.game.events.on('e2e:spawn-power-up', this.e2eSpawnPowerUp, this);
      this.game.events.on('e2e:clear-level', this.e2eClearLevel, this);
      this.game.events.on('e2e:lose-life', this.e2eLoseLife, this);
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    this.syncDisplay();
    this.emitSnapshot();
  }

  update(_time: number, delta: number) {
    if (this.isTerminal()) return;
    this.accumulator += Math.min(delta, 100);

    while (
      this.accumulator >= SIMULATION_STEP_MS &&
      !this.isTerminal()
    ) {
      const input = this.readInput();
      this.recordInput(input);
      const before = this.snapshotKey();
      const events = stepGame(this.state, input);
      this.handleEvents(events);
      this.syncDisplay();
      if (before !== this.snapshotKey()) this.emitSnapshot();
      if (this.isTerminal()) this.emitFinishedRun();
      this.accumulator -= SIMULATION_STEP_MS;
    }
  }

  private readInput(): ReplayInput {
    const input: ReplayInput = {
      pointerX: this.pointerTargetX,
      left: this.cursors.left.isDown || this.keys.a.isDown,
      right: this.cursors.right.isDown || this.keys.d.isDown,
      launch: this.launchPending,
      advanceLevel: this.advanceLevelPending,
    };
    this.pointerTargetX = null;
    this.launchPending = false;
    this.advanceLevelPending = false;
    return input;
  }

  private recordInput(input: ReplayInput) {
    if (!this.sessionId || this.replayOverflow) return;
    this.replayTicks += 1;
    if (this.replayTicks > MAX_REPLAY_TICKS) {
      this.replayOverflow = true;
      return;
    }

    const previous = this.replay[this.replay.length - 1];
    if (previous && sameInput(previous, input)) {
      previous.ticks += 1;
      return;
    }
    if (this.replay.length >= MAX_REPLAY_SEGMENTS) {
      this.replayOverflow = true;
      return;
    }
    this.replay.push({ ...input, ticks: 1 });
  }

  private handleEvents(events: SimulationEvent[]) {
    for (const event of events) {
      if (event.type === 'brick-hit') {
        this.playParticleBurst(event.color, event.x, event.y, 12);
        this.audio.play('brick');
      } else if (event.type === 'power-up-collected') {
        this.playParticleBurst(POWER_UP_TINTS[event.powerUp], event.x, event.y, 18);
        this.audio.play('power-up');
      } else if (event.type === 'level-advanced') {
        this.audio.play('level');
      } else {
        this.audio.play(event.status === 'won' ? 'win' : 'lose');
      }
    }
  }

  private isTerminal() {
    return this.state.status === 'won' || this.state.status === 'lost';
  }

  getDebugState(): GameDebugState {
    return {
      sessionId: this.sessionId,
      seed: this.sessionSeed,
      status: this.state.status,
      score: this.state.score,
      lives: this.state.lives,
      level: this.state.level,
      paddleX: this.state.paddleX,
      ballX: this.state.ballX,
      ballY: this.state.ballY,
      ballVelocityX: this.state.ballVelocityX,
      ballVelocityY: this.state.ballVelocityY,
      widePaddle: this.state.wideRemainingMs > 0,
    };
  }

  private setSession(session: GameSession) {
    if (!session.id || !Number.isInteger(session.seed)) return;
    this.sessionId = session.id;
    this.sessionSeed = session.seed;
    this.state = createGameState(session.seed);
    this.pointerTargetX = null;
    this.launchPending = false;
    this.advanceLevelPending = false;
    this.accumulator = 0;
    this.replayTicks = 0;
    this.replayOverflow = false;
    this.replay = [];
    this.syncDisplay();
    this.emitSnapshot();
  }

  private queueLaunch() {
    if (this.state.status !== 'ready' || !this.sessionId) return;
    this.audio.unlock();
    this.launchPending = true;
  }

  private queueAdvanceLevel() {
    if (this.state.status === 'level-complete') this.advanceLevelPending = true;
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    this.pointerTargetX = pointer.x;
    this.queueLaunch();
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    this.pointerTargetX = pointer.x;
  }

  private syncDisplay() {
    const paddleWidth = this.state.wideRemainingMs > 0 ? WIDE_PADDLE_WIDTH : PADDLE_WIDTH;
    this.paddle.setSize(paddleWidth, PADDLE_HEIGHT);
    this.paddle.setPosition(this.state.paddleX, PADDLE_Y);
    this.ball.setPosition(this.state.ballX, this.state.ballY);
    this.syncBricks();
    this.syncPowerUps();
  }

  private syncBricks() {
    const activeIds = new Set(this.state.bricks.map((brick) => brick.id));
    for (const [id, object] of this.brickObjects) {
      if (!activeIds.has(id)) {
        object.destroy();
        this.brickObjects.delete(id);
      }
    }
    for (const brick of this.state.bricks) {
      if (this.brickObjects.has(brick.id)) continue;
      this.brickObjects.set(
        brick.id,
        this.add.rectangle(brick.x, brick.y, 78, 22, brick.color),
      );
    }
  }

  private syncPowerUps() {
    const activeIds = new Set(this.state.powerUps.map((powerUp) => powerUp.id));
    for (const [id, object] of this.powerUpObjects) {
      if (!activeIds.has(id)) {
        object.destroy();
        this.powerUpObjects.delete(id);
      }
    }
    for (const powerUp of this.state.powerUps) {
      const existing = this.powerUpObjects.get(powerUp.id);
      if (existing) {
        existing.setPosition(powerUp.x, powerUp.y);
        continue;
      }
      const item = this.add
        .text(powerUp.x, powerUp.y, POWER_UP_PRESENTATION[powerUp.type].icon, {
          color:
            powerUp.type === 'wide'
              ? '#54f1d2'
              : powerUp.type === 'slow'
                ? '#9e9bff'
                : powerUp.type === 'double'
                  ? '#ffd166'
                  : '#ff7189',
          fontFamily: 'Arial, sans-serif',
          fontSize: '24px',
          fontStyle: 'bold',
          stroke: '#0d1328',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(2);
      this.powerUpObjects.set(powerUp.id, item);
    }
  }

  private snapshotKey() {
    return [
      this.state.status,
      this.state.score,
      this.state.lives,
      this.state.level,
      this.state.slowRemainingMs > 0,
      this.state.wideRemainingMs > 0,
      this.state.doubleRemainingMs > 0,
    ].join(':');
  }

  private emitSnapshot() {
    this.game.events.emit('game-snapshot', {
      status: this.state.status,
      score: this.state.score,
      lives: this.state.lives,
      level: this.state.level,
      maxLevel: LEVELS.length,
      activePowerUps: getActivePowerUps(this.state),
    } satisfies GameSnapshot);
  }

  private emitFinishedRun() {
    if (!this.sessionId) return;
    this.game.events.emit('game-finished', {
      sessionId: this.sessionId,
      replay: this.replayOverflow ? null : this.replay.map((segment) => ({ ...segment })),
    } satisfies FinishedRun);
  }

  private onShutdown() {
    this.input.keyboard?.off('keydown-SPACE', this.queueLaunch, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.game.events.off('launch', this.queueLaunch, this);
    this.game.events.off('advance-level', this.queueAdvanceLevel, this);
    this.game.events.off('set-muted', this.audio.setMuted, this.audio);
    this.game.events.off('set-session', this.setSession, this);
    if (isE2ETestMode) {
      this.game.events.off('e2e:spawn-power-up', this.e2eSpawnPowerUp, this);
      this.game.events.off('e2e:clear-level', this.e2eClearLevel, this);
      this.game.events.off('e2e:lose-life', this.e2eLoseLife, this);
    }
    this.audio.dispose();
  }

  private createParticles() {
    const texture = this.add.graphics();
    texture.fillStyle(0xffffff, 1);
    texture.fillCircle(4, 4, 4);
    texture.generateTexture('brick-breaker-particle', 8, 8);
    texture.destroy();
    this.particles = this.add.particles(0, 0, 'brick-breaker-particle', {
      speed: { min: 55, max: 170 },
      lifespan: 500,
      gravityY: 110,
      scale: { start: 0.8, end: 0 },
      alpha: { start: 1, end: 0 },
      emitting: false,
      frequency: -1,
      maxAliveParticles: 180,
    });
    this.particles.setDepth(5);
  }

  private playParticleBurst(color: number, x: number, y: number, amount: number) {
    this.particles.setParticleTint(color);
    this.particles.explode(amount, x, y);
  }

  private e2eSpawnPowerUp(type: PowerUpType) {
    if (this.state.status !== 'playing') return;
    this.state.powerUps.push({
      id: this.state.nextPowerUpId,
      type,
      x: this.state.paddleX,
      y: PADDLE_Y,
    });
    this.state.nextPowerUpId += 1;
  }

  private e2eClearLevel() {
    if (this.state.status !== 'playing') return;
    this.replayOverflow = true;
    this.state.score += this.state.bricks.length * 10;
    this.state.bricks = [];
    const events: SimulationEvent[] = [];
    if (this.state.level === LEVELS.length) {
      this.state.status = 'won';
      events.push({ type: 'finished', status: 'won' });
    } else {
      this.state.status = 'level-complete';
    }
    this.handleEvents(events);
    this.syncDisplay();
    this.emitSnapshot();
    if (this.state.status === 'won') this.emitFinishedRun();
  }

  private e2eLoseLife() {
    if (this.state.status !== 'playing' && this.state.status !== 'ready') return;
    this.replayOverflow = true;
    this.state.lives -= 1;
    if (this.state.lives <= 0) {
      this.state.status = 'lost';
      this.handleEvents([{ type: 'finished', status: 'lost' }]);
      this.emitFinishedRun();
    } else {
      this.state.status = 'ready';
      this.state.ballX = this.state.paddleX;
      this.state.ballY = PADDLE_Y - 22;
      this.state.ballVelocityX = 0;
      this.state.ballVelocityY = 0;
    }
    this.syncDisplay();
    this.emitSnapshot();
  }
}

function sameInput(left: ReplaySegment, right: ReplayInput) {
  return (
    left.pointerX === right.pointerX &&
    left.left === right.left &&
    left.right === right.right &&
    left.launch === right.launch &&
    left.advanceLevel === right.advanceLevel
  );
}
