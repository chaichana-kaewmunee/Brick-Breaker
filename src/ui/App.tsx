import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import Phaser from 'phaser';
import {
  BrickBreakerScene,
  GAME_HEIGHT,
  GAME_WIDTH,
  type FinishedRun,
  type GameSession,
  type GameSnapshot,
} from '../game/BrickBreakerScene';
import { LEVELS } from '../game/levels';
import { POWER_UP_PRESENTATION } from '../game/powerUps';
import { isE2ETestMode } from '../game/e2eMode';
import { getLocalizedError, translations, type Language } from './translations';

const LANGUAGE_STORAGE_KEY = 'brick-breaker-language';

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
  maxLevel: LEVELS.length,
  activePowerUps: [],
};

async function fetchScores(): Promise<ScoreEntry[]> {
  const response = await fetch('/api/scores');
  if (!response.ok) throw new Error('scoresLoadFailed');
  return response.json() as Promise<ScoreEntry[]>;
}

async function createGameSession(): Promise<GameSession> {
  const response = await fetch('/api/game-sessions', { method: 'POST' });
  if (!response.ok) {
    throw new Error(response.status === 429 ? 'sessionRateLimited' : 'sessionCreateFailed');
  }
  return response.json() as Promise<GameSession>;
}

function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'th';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'th';
}

export default function App() {
  const gameHost = useRef<HTMLDivElement>(null);
  const game = useRef<Phaser.Game | null>(null);
  const mutedRef = useRef(false);
  const [language, setLanguage] = useState<Language>(getInitialLanguage);
  const languageRef = useRef(language);
  languageRef.current = language;
  const text = translations[language];
  const [highScore, setHighScore] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    const saved = Number(window.localStorage.getItem('brick-breaker-high-score') ?? '0');
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  });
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

  useEffect(() => {
    document.documentElement.lang = language;
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  }, [language]);

  const refreshScores = useCallback(async () => {
    try {
      setScores(await fetchScores());
      setScoresError('');
    } catch (error) {
      setScoresError(getLocalizedError(error, languageRef.current));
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
      setSessionError(getLocalizedError(error, languageRef.current));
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

  useEffect(() => {
    if (snapshot.score <= highScore) return;
    setHighScore(snapshot.score);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('brick-breaker-high-score', String(snapshot.score));
    }
  }, [snapshot.score, highScore]);

  function toggleMuted() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    game.current?.events.emit('set-muted', next);
  }

  async function submitScore(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!finishedRun?.replay) {
      setScoresError(text.errors.replayUnavailable);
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
        throw new Error(result.error ?? 'scoreSubmitFailed');
      }
      setPlayerName('');
      await refreshScores();
    } catch (error) {
      setScoresError(getLocalizedError(error, languageRef.current));
    } finally {
      setSaving(false);
    }
  }

  const finished = snapshot.status === 'won' || snapshot.status === 'lost';

  return (
    <main className="page-shell" lang={language}>
      <header className="site-header">
        <a className="brand" href="/" aria-label={text.brandLabel}>
          <span className="brand-mark">B</span>
          <span>NEON<span className="brand-accent">ARCADE</span></span>
        </a>
        <div className="header-tools">
          <span className="header-note">{text.tagline}</span>
          <div className="language-switch" role="group" aria-label={text.languageLabel}>
            <button
              type="button"
              aria-pressed={language === 'th'}
              onClick={() => setLanguage('th')}
            >
              ไทย
            </button>
            <button
              type="button"
              aria-pressed={language === 'en'}
              onClick={() => setLanguage('en')}
            >
              English
            </button>
          </div>
        </div>
      </header>

      <section className="game-layout" aria-label={text.gameLabel}>
        <div className="game-column">
          <div className="game-heading">
            <div>
              <p className="eyebrow">{text.eyebrow}</p>
              <h1>Brick <span>Breaker</span></h1>
            </div>
            <div className="game-actions">
              <button
                className="icon-button mute-button"
                type="button"
                aria-label={muted ? text.unmute : text.mute}
                aria-pressed={muted}
                onClick={toggleMuted}
              >
                <span aria-hidden="true">{muted ? '♩̸' : '♫'}</span>
                <span>{muted ? text.soundOff : text.soundOn}</span>
              </button>
              <button
                className="icon-button"
                type="button"
                aria-label={text.newGame}
                disabled={creatingSession || !sessionReady}
                onClick={() => void beginNewGame()}
              >
                ↻ <span>{text.newGame}</span>
              </button>
            </div>
          </div>

          <div className="game-frame">
            <div className="game-stats" aria-live="polite">
              <div><span>{text.score}</span><strong>{String(snapshot.score).padStart(4, '0')}</strong></div>
              <div><span>{text.highScore}</span><strong>{String(Math.max(highScore, snapshot.score)).padStart(4, '0')}</strong></div>
              <div><span>{text.lives}</span><strong className="lives">{'♥ '.repeat(snapshot.lives).trim() || '—'}</strong></div>
              <div><span>{text.level}</span><strong>{String(snapshot.level).padStart(2, '0')} / {String(snapshot.maxLevel).padStart(2, '0')}</strong></div>
            </div>
            <div className="powerup-hud" aria-live="polite">
              <span className="powerup-title">{text.powerUps}</span>
              {snapshot.activePowerUps.length === 0 && <span className="powerup-empty">{text.powerUpHint}</span>}
              {snapshot.activePowerUps.map((type) => (
                <span className={`powerup-chip powerup-${type}`} key={type}>
                  {POWER_UP_PRESENTATION[type].icon} {text.powerUpLabels[type]}
                </span>
              ))}
            </div>
            {sessionError && <p className="error-message">{sessionError}</p>}
            <div className="canvas-wrap">
              <div className="game-host" ref={gameHost} />
              {snapshot.status === 'ready' && (
                <div className="game-overlay">
                  <span className="overlay-icon">✦</span>
                  <h2>{snapshot.lives === 3 ? text.readyTitle : text.ballLostTitle}</h2>
                  <p>{text.controls}</p>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={creatingSession || !sessionReady}
                    onClick={() => game.current?.events.emit('launch')}
                  >
                    {text.startGame} <span>→</span>
                  </button>
                  <small>{text.spaceToLaunch}</small>
                </div>
              )}
              {snapshot.status === 'level-complete' && (
                <div className="game-overlay">
                  <span className="overlay-icon">✦</span>
                  <h2>{text.levelPassed(snapshot.level)}</h2>
                  <p>{text.nextLevelHint}</p>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => game.current?.events.emit('advance-level')}
                  >
                    {text.goToLevel(snapshot.level + 1)} <span>→</span>
                  </button>
                </div>
              )}
              {finished && (
                <div className="game-overlay">
                  <span className="overlay-icon">{snapshot.status === 'won' ? '✦' : '♡'}</span>
                  <h2>{snapshot.status === 'won' ? text.wonTitle : text.lostTitle}</h2>
                  <p>{text.yourScore} <strong>{snapshot.score}</strong></p>
                  {snapshot.score > 0 && finishedRun?.replay && (
                    <form className="score-form" onSubmit={submitScore}>
                      <input
                        aria-label={text.playerName}
                        maxLength={16}
                        onChange={(event) => setPlayerName(event.target.value)}
                        placeholder={text.playerNamePlaceholder}
                        required
                        value={playerName}
                      />
                      <button className="primary-button" disabled={saving} type="submit">
                        {saving ? text.savingScore : text.saveScore}
                      </button>
                    </form>
                  )}
                  {snapshot.score > 0 && !finishedRun?.replay && (
                    <p className="error-message">{text.replayUnavailable}</p>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    disabled={creatingSession}
                    onClick={() => void beginNewGame()}
                  >
                    {text.playAgain}
                  </button>
                </div>
              )}
            </div>
          </div>
          <p className="control-hint">{text.controlHint}</p>
          <div className="powerup-legend" aria-label={text.powerUpLegend}>
            {(['wide', 'slow', 'life'] as const).map((type) => (
              <span key={type}>
                <strong className={`powerup-icon powerup-${type}`}>
                  {POWER_UP_PRESENTATION[type].icon}
                </strong>
                {text.powerUpLabels[type]}
              </span>
            ))}
          </div>
        </div>

        <aside className="leaderboard">
          <div className="leaderboard-title">
            <div>
              <p className="eyebrow">{text.leaderboardEyebrow}</p>
              <h2>{text.leaderboardTitle}</h2>
            </div>
            <span className="trophy">♛</span>
          </div>
          <div className="leaderboard-list">
            {scores.length === 0 && !scoresError && (
              <p className="empty-state">
                {text.leaderboardEmptyTitle}<br />{text.leaderboardEmptyDescription}
              </p>
            )}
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
            <span className="online-dot" /> {text.topPlayers}
          </div>
        </aside>
      </section>

      <footer className="site-footer">
        <span>{text.footer}</span>
        <span>PHASER · REACT · BUN</span>
      </footer>
    </main>
  );
}
