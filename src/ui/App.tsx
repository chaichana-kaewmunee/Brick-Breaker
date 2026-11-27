import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Phaser from 'phaser';
import {
  BrickBreakerScene,
  GAME_HEIGHT,
  GAME_WIDTH,
  type FinishedRun,
  type GameSession,
  type GameSnapshot,
} from '../game/BrickBreakerScene';
import { POWER_UP_PRESENTATION } from '../game/powerUps';
import { isE2ETestMode } from '../game/e2eMode';

interface ScoreEntry {
  id: number;
  name: string;
  score: number;
  createdAt: string;
}

const initialSnapshot: GameSnapshot = {
  status: 'ready',
  score: 0,
  lives: 3,
  level: 1,
  maxLevel: 3,
  activePowerUps: [],
};

async function fetchScores(): Promise<ScoreEntry[]> {
  const response = await fetch('/api/scores');
  if (!response.ok) throw new Error('โหลดตารางคะแนนไม่สำเร็จ');
  return response.json() as Promise<ScoreEntry[]>;
}

async function createGameSession(): Promise<GameSession> {
  const response = await fetch('/api/game-sessions', { method: 'POST' });
  if (!response.ok) throw new Error('เริ่มเกมไม่ได้ กรุณาลองอีกครั้ง');
  return response.json() as Promise<GameSession>;
}

export default function App() {
  const gameHost = useRef<HTMLDivElement>(null);
  const game = useRef<Phaser.Game | null>(null);
  const mutedRef = useRef(false);
  const sessionRef = useRef<GameSession | null>(null);
  const appliedSessionRef = useRef<string | null>(null);
  const sceneReadyRef = useRef(false);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [muted, setMuted] = useState(false);
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [playerName, setPlayerName] = useState('');
  const [scoresError, setScoresError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingSession, setCreatingSession] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [finishedRun, setFinishedRun] = useState<FinishedRun | null>(null);

  const refreshScores = useCallback(async () => {
    try {
      setScores(await fetchScores());
      setScoresError('');
    } catch (error) {
      setScoresError(error instanceof Error ? error.message : 'เกิดข้อผิดพลาด');
    }
  }, []);

  const beginNewGame = useCallback(async () => {
    setCreatingSession(true);
    setSessionReady(false);
    setSessionError('');
    setScoresError('');
    try {
      const session = await createGameSession();
      sessionRef.current = session;
      appliedSessionRef.current = null;
      setSessionReady(true);
      setFinishedRun(null);
      if (sceneReadyRef.current && game.current) {
        appliedSessionRef.current = session.id;
        game.current.events.emit('set-session', session);
      }
    } catch (error) {
      sessionRef.current = null;
      setSessionError(error instanceof Error ? error.message : 'เริ่มเกมไม่ได้');
    } finally {
      setCreatingSession(false);
    }
  }, []);

  useEffect(() => {
    if (!gameHost.current) return;

    const instance = new Phaser.Game({
      type: Phaser.AUTO,
      parent: gameHost.current,
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      backgroundColor: '#0d1328',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [BrickBreakerScene],
    });
    game.current = instance;

    let soundInitialized = false;
    const onSnapshot = (next: GameSnapshot) => {
      setSnapshot(next);
      sceneReadyRef.current = true;
      if (sessionRef.current && appliedSessionRef.current !== sessionRef.current.id) {
        appliedSessionRef.current = sessionRef.current.id;
        instance.events.emit('set-session', sessionRef.current);
      }
      if (!soundInitialized) {
        instance.events.emit('set-muted', mutedRef.current);
        soundInitialized = true;
      }
      if (isE2ETestMode && !window.__BRICK_BREAKER_E2E__) {
        window.__BRICK_BREAKER_E2E__ = {
          spawnPowerUp: (type) => instance.events.emit('e2e:spawn-power-up', type),
          clearLevel: () => instance.events.emit('e2e:clear-level'),
          loseLife: () => instance.events.emit('e2e:lose-life'),
        };
      }
      if (isE2ETestMode && !window.__BRICK_BREAKER_E2E_OBSERVER__) {
        const scene = instance.scene.getScene('BrickBreaker') as BrickBreakerScene;
        window.__BRICK_BREAKER_E2E_OBSERVER__ = {
          getState: () => scene.getDebugState(),
        };
      }
    };
    const onFinished = (run: FinishedRun) => setFinishedRun(run);
    instance.events.on('game-snapshot', onSnapshot);
    instance.events.on('game-finished', onFinished);
    void refreshScores();
    void beginNewGame();

    return () => {
      instance.events.off('game-snapshot', onSnapshot);
      instance.events.off('game-finished', onFinished);
      sceneReadyRef.current = false;
      sessionRef.current = null;
      appliedSessionRef.current = null;
      if (isE2ETestMode) {
        delete window.__BRICK_BREAKER_E2E__;
        delete window.__BRICK_BREAKER_E2E_OBSERVER__;
      }
      instance.destroy(true);
      game.current = null;
    };
  }, [beginNewGame, refreshScores]);

  function toggleMuted() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    game.current?.events.emit('set-muted', next);
  }

  async function submitScore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!finishedRun?.replay) {
      setScoresError('ไม่พบข้อมูลการเล่นที่ตรวจสอบได้ กรุณาเริ่มเกมใหม่');
      return;
    }
    setSaving(true);
    setScoresError('');

    try {
      const response = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: finishedRun.sessionId,
          name: playerName.trim(),
          replay: finishedRun.replay,
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error ?? 'บันทึกคะแนนไม่สำเร็จ');
      }
      setPlayerName('');
      await refreshScores();
    } catch (error) {
      setScoresError(error instanceof Error ? error.message : 'เกิดข้อผิดพลาด');
    } finally {
      setSaving(false);
    }
  }

  const finished = snapshot.status === 'won' || snapshot.status === 'lost';

  return (
    <main className="page-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Brick Breaker home">
          <span className="brand-mark">B</span>
          <span>NEON<span className="brand-accent">ARCADE</span></span>
        </a>
        <span className="header-note">CLASSIC BRICK BREAKER</span>
      </header>

      <section className="game-layout" aria-label="Brick Breaker game">
        <div className="game-column">
          <div className="game-heading">
            <div>
              <p className="eyebrow">READY PLAYER ONE</p>
              <h1>Brick <span>Breaker</span></h1>
            </div>
            <div className="game-actions">
              <button
                className="icon-button mute-button"
                type="button"
                aria-label={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
                aria-pressed={muted}
                onClick={toggleMuted}
              >
                <span aria-hidden="true">{muted ? '♩̸' : '♫'}</span>
                <span>{muted ? 'เสียงปิด' : 'เสียงเปิด'}</span>
              </button>
              <button
                className="icon-button"
                type="button"
                aria-label="เริ่มเกมใหม่"
                disabled={creatingSession || !sessionReady}
                onClick={() => void beginNewGame()}
              >
                ↻ <span>เริ่มใหม่</span>
              </button>
            </div>
          </div>

          <div className="game-frame">
            <div className="game-stats" aria-live="polite">
              <div><span>SCORE</span><strong>{String(snapshot.score).padStart(4, '0')}</strong></div>
              <div><span>LIVES</span><strong className="lives">{'♥ '.repeat(snapshot.lives).trim() || '—'}</strong></div>
              <div><span>LEVEL</span><strong>{String(snapshot.level).padStart(2, '0')} / {String(snapshot.maxLevel).padStart(2, '0')}</strong></div>
            </div>
            <div className="powerup-hud" aria-live="polite">
              <span className="powerup-title">POWER-UPS</span>
              {snapshot.activePowerUps.length === 0 && <span className="powerup-empty">เก็บไอเทมเพื่อรับพลังพิเศษ</span>}
              {snapshot.activePowerUps.map((type) => (
                <span className={`powerup-chip powerup-${type}`} key={type}>
                  {POWER_UP_PRESENTATION[type].icon} {POWER_UP_PRESENTATION[type].label}
                </span>
              ))}
            </div>
            {sessionError && <p className="error-message">{sessionError}</p>}
            <div className="canvas-wrap">
              <div className="game-host" ref={gameHost} />
              {snapshot.status === 'ready' && (
                <div className="game-overlay">
                  <span className="overlay-icon">✦</span>
                  <h2>{snapshot.lives === 3 ? 'พร้อมหรือยัง?' : 'เสียลูกบอล!'}</h2>
                  <p>ใช้เมาส์หรือปุ่ม ← → เพื่อเลื่อนแท่น</p>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={creatingSession || !sessionReady}
                    onClick={() => game.current?.events.emit('launch')}
                  >
                    เริ่มเล่น <span>→</span>
                  </button>
                  <small>หรือกด SPACE เพื่อปล่อยลูกบอล</small>
                </div>
              )}
              {snapshot.status === 'level-complete' && (
                <div className="game-overlay">
                  <span className="overlay-icon">✦</span>
                  <h2>ผ่านด่าน {snapshot.level} แล้ว!</h2>
                  <p>ด่านถัดไปจะเร็วขึ้น เตรียมตัวให้พร้อม</p>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => game.current?.events.emit('advance-level')}
                  >
                    ไปด่าน {snapshot.level + 1} <span>→</span>
                  </button>
                </div>
              )}
              {finished && (
                <div className="game-overlay">
                  <span className="overlay-icon">{snapshot.status === 'won' ? '✦' : '♡'}</span>
                  <h2>{snapshot.status === 'won' ? 'ยอดเยี่ยม!' : 'จบเกมแล้ว'}</h2>
                  <p>คะแนนของคุณ <strong>{snapshot.score}</strong></p>
                  {snapshot.score > 0 && finishedRun?.replay && (
                    <form className="score-form" onSubmit={submitScore}>
                      <input
                        aria-label="ชื่อผู้เล่น"
                        maxLength={16}
                        onChange={(event) => setPlayerName(event.target.value)}
                        placeholder="ชื่อของคุณ"
                        required
                        value={playerName}
                      />
                      <button className="primary-button" disabled={saving} type="submit">
                        {saving ? 'กำลังบันทึก…' : 'บันทึกคะแนน'}
                      </button>
                    </form>
                  )}
                  {snapshot.score > 0 && !finishedRun?.replay && (
                    <p className="error-message">ไม่พบข้อมูลการเล่นที่ตรวจสอบได้ กรุณาเริ่มเกมใหม่</p>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    disabled={creatingSession}
                    onClick={() => void beginNewGame()}
                  >
                    เล่นอีกครั้ง
                  </button>
                </div>
              )}
            </div>
          </div>
          <p className="control-hint">เลื่อนเมาส์หรือใช้ <kbd>←</kbd> <kbd>→</kbd> · กด <kbd>SPACE</kbd> เพื่อปล่อยลูกบอล</p>
          <div className="powerup-legend" aria-label="คำอธิบายไอเทม">
            {(['wide', 'slow', 'life'] as const).map((type) => (
              <span key={type}>
                <strong className={`powerup-icon powerup-${type}`}>
                  {POWER_UP_PRESENTATION[type].icon}
                </strong>
                {POWER_UP_PRESENTATION[type].label}
              </span>
            ))}
          </div>
        </div>

        <aside className="leaderboard">
          <div className="leaderboard-title">
            <div>
              <p className="eyebrow">HALL OF FAME</p>
              <h2>คะแนนสูงสุด</h2>
            </div>
            <span className="trophy">♛</span>
          </div>
          <div className="leaderboard-list">
            {scores.length === 0 && !scoresError && <p className="empty-state">ยังไม่มีคะแนน<br />มาเป็นคนแรกกันเลย!</p>}
            {scores.map((entry, index) => (
              <div className={`score-row ${index === 0 ? 'top-score' : ''}`} key={entry.id}>
                <span className="rank">{String(index + 1).padStart(2, '0')}</span>
                <span className="player-name">{entry.name}</span>
                <strong>{entry.score.toLocaleString()}</strong>
              </div>
            ))}
            {scoresError && <p className="error-message">{scoresError}</p>}
          </div>
          <div className="leaderboard-footer">
            <span className="online-dot" /> TOP 10 PLAYERS
          </div>
        </aside>
      </section>

      <footer className="site-footer">
        <span>BUILT FOR THE LOVE OF ARCADE</span>
        <span>PHASER · REACT · BUN</span>
      </footer>
    </main>
  );
}
