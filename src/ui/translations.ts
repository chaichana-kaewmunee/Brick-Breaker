import type { PowerUpType } from '../game/powerUps';

export type Language = 'th' | 'en';

type ErrorKey =
  | 'scoresLoadFailed'
  | 'sessionCreateFailed'
  | 'sessionRateLimited'
  | 'invalidPlayerName'
  | 'scoreRateLimited'
  | 'sessionNotFound'
  | 'sessionExpired'
  | 'sessionAlreadyUsed'
  | 'invalidReplay'
  | 'gameNotFinished'
  | 'scoreSubmitFailed'
  | 'replayUnavailable'
  | 'generic';

interface Translation {
  languageLabel: string;
  tagline: string;
  brandLabel: string;
  gameLabel: string;
  eyebrow: string;
  score: string;
  highScore: string;
  lives: string;
  level: string;
  powerUps: string;
  powerUpHint: string;
  powerUpLabels: Record<PowerUpType, string>;
  soundOn: string;
  soundOff: string;
  mute: string;
  unmute: string;
  newGame: string;
  readyTitle: string;
  ballLostTitle: string;
  controls: string;
  startGame: string;
  spaceToLaunch: string;
  levelPassed: (level: number) => string;
  nextLevelHint: string;
  goToLevel: (level: number) => string;
  wonTitle: string;
  lostTitle: string;
  yourScore: string;
  playerName: string;
  playerNamePlaceholder: string;
  saveScore: string;
  savingScore: string;
  playAgain: string;
  replayUnavailable: string;
  controlHint: string;
  powerUpLegend: string;
  leaderboardEyebrow: string;
  leaderboardTitle: string;
  leaderboardEmptyTitle: string;
  leaderboardEmptyDescription: string;
  topPlayers: string;
  footer: string;
  errors: Record<ErrorKey, string>;
}

export const translations: Record<Language, Translation> = {
  th: {
    languageLabel: 'เลือกภาษา',
    tagline: 'เกมตู้คลาสสิก',
    brandLabel: 'หน้าแรก Brick Breaker',
    gameLabel: 'เกม Brick Breaker',
    eyebrow: 'พร้อมหรือยัง ผู้เล่นหนึ่ง',
    score: 'คะแนน',
    highScore: 'สูงสุด',
    lives: 'ชีวิต',
    level: 'ด่าน',
    powerUps: 'พลังพิเศษ',
    powerUpHint: 'เก็บไอเทมเพื่อรับพลังพิเศษ',
    powerUpLabels: {
      wide: 'แท่นกว้าง',
      slow: 'ลูกบอลช้า',
      life: 'เพิ่มชีวิต',
      double: 'คะแนน x2',
    },
    soundOn: 'เสียงเปิด',
    soundOff: 'เสียงปิด',
    mute: 'ปิดเสียง',
    unmute: 'เปิดเสียง',
    newGame: 'เริ่มใหม่',
    readyTitle: 'พร้อมหรือยัง?',
    ballLostTitle: 'เสียลูกบอล!',
    controls: 'ใช้เมาส์หรือปุ่ม ← → เพื่อเลื่อนแท่น',
    startGame: 'เริ่มเล่น',
    spaceToLaunch: 'หรือกด SPACE เพื่อปล่อยลูกบอล',
    levelPassed: (level) => `ผ่านด่าน ${level} แล้ว!`,
    nextLevelHint: 'ด่านถัดไปจะเร็วขึ้น เตรียมตัวให้พร้อม',
    goToLevel: (level) => `ไปด่าน ${level}`,
    wonTitle: 'ยอดเยี่ยม!',
    lostTitle: 'จบเกมแล้ว',
    yourScore: 'คะแนนของคุณ',
    playerName: 'ชื่อผู้เล่น',
    playerNamePlaceholder: 'ชื่อของคุณ',
    saveScore: 'บันทึกคะแนน',
    savingScore: 'กำลังบันทึก…',
    playAgain: 'เล่นอีกครั้ง',
    replayUnavailable: 'ไม่พบข้อมูลการเล่นที่ตรวจสอบได้ กรุณาเริ่มเกมใหม่',
    controlHint: 'เลื่อนเมาส์หรือใช้ ← → · กด SPACE เพื่อปล่อยลูกบอล',
    powerUpLegend: 'คำอธิบายไอเทม',
    leaderboardEyebrow: 'สุดยอดผู้เล่น',
    leaderboardTitle: 'คะแนนสูงสุด',
    leaderboardEmptyTitle: 'ยังไม่มีคะแนน',
    leaderboardEmptyDescription: 'มาเป็นคนแรกกันเลย!',
    topPlayers: '10 อันดับผู้เล่น',
    footer: 'สร้างขึ้นเพื่อคนรักเกมอาร์เคด',
    errors: {
      scoresLoadFailed: 'โหลดตารางคะแนนไม่สำเร็จ',
      sessionCreateFailed: 'เริ่มเกมไม่ได้ กรุณาลองอีกครั้ง',
      sessionRateLimited: 'สร้างเกมบ่อยเกินไป กรุณารอสักครู่',
      invalidPlayerName: 'ชื่อผู้เล่นต้องมีความยาว 1–16 ตัวอักษร',
      scoreRateLimited: 'บันทึกคะแนนบ่อยเกินไป กรุณารอสักครู่',
      sessionNotFound: 'ไม่พบ game session',
      sessionExpired: 'game session หมดอายุแล้ว',
      sessionAlreadyUsed: 'game session นี้ถูกใช้บันทึกคะแนนแล้ว',
      invalidReplay: 'replay ไม่ถูกต้อง',
      gameNotFinished: 'เกมยังไม่จบ',
      scoreSubmitFailed: 'บันทึกคะแนนไม่สำเร็จ',
      replayUnavailable: 'ไม่พบข้อมูลการเล่นที่ตรวจสอบได้ กรุณาเริ่มเกมใหม่',
      generic: 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง',
    },
  },
  en: {
    languageLabel: 'Language',
    tagline: 'CLASSIC ARCADE',
    brandLabel: 'Brick Breaker home',
    gameLabel: 'Brick Breaker game',
    eyebrow: 'READY PLAYER ONE',
    score: 'SCORE',
    highScore: 'HIGH',
    lives: 'LIVES',
    level: 'LEVEL',
    powerUps: 'POWER-UPS',
    powerUpHint: 'Collect items for special powers',
    powerUpLabels: {
      wide: 'Wide Paddle',
      slow: 'Slow Ball',
      life: 'Extra Life',
      double: 'Double Score',
    },
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    mute: 'Mute sound',
    unmute: 'Unmute sound',
    newGame: 'New game',
    readyTitle: 'Ready to play?',
    ballLostTitle: 'Ball lost!',
    controls: 'Move the paddle with your mouse or ← →',
    startGame: 'Start game',
    spaceToLaunch: 'Or press SPACE to launch',
    levelPassed: (level) => `Level ${level} complete!`,
    nextLevelHint: 'The next level is faster. Get ready!',
    goToLevel: (level) => `Go to level ${level}`,
    wonTitle: 'Excellent!',
    lostTitle: 'Game over',
    yourScore: 'Your score',
    playerName: 'Player name',
    playerNamePlaceholder: 'Your name',
    saveScore: 'Save score',
    savingScore: 'Saving…',
    playAgain: 'Play again',
    replayUnavailable: 'Verified game data is unavailable. Please start a new game.',
    controlHint: 'Move the mouse or use ← → · Press SPACE to launch',
    powerUpLegend: 'Power-up guide',
    leaderboardEyebrow: 'HALL OF FAME',
    leaderboardTitle: 'Leaderboard',
    leaderboardEmptyTitle: 'No scores yet',
    leaderboardEmptyDescription: 'Be the first to set a score!',
    topPlayers: 'TOP 10 PLAYERS',
    footer: 'BUILT FOR ARCADE FANS',
    errors: {
      scoresLoadFailed: 'Could not load the leaderboard.',
      sessionCreateFailed: 'Could not start the game. Please try again.',
      sessionRateLimited: 'Too many games started. Please wait a moment.',
      invalidPlayerName: 'Player name must be 1–16 characters long.',
      scoreRateLimited: 'Too many score submissions. Please wait a moment.',
      sessionNotFound: 'Game session not found.',
      sessionExpired: 'Game session has expired.',
      sessionAlreadyUsed: 'This game session has already been submitted.',
      invalidReplay: 'The game replay is invalid.',
      gameNotFinished: 'The game is not finished yet.',
      scoreSubmitFailed: 'Could not save the score.',
      replayUnavailable: 'Verified game data is unavailable. Please start a new game.',
      generic: 'Something went wrong. Please try again.',
    },
  },
};

const serverErrorKeys: Record<string, ErrorKey> = {
  'สร้างเกมบ่อยเกินไป กรุณารอสักครู่': 'sessionRateLimited',
  'ชื่อผู้เล่นต้องมีความยาว 1–16 ตัวอักษร': 'invalidPlayerName',
  'บันทึกคะแนนบ่อยเกินไป กรุณารอสักครู่': 'scoreRateLimited',
  'ไม่พบ game session': 'sessionNotFound',
  'game session หมดอายุแล้ว': 'sessionExpired',
  'game session นี้ถูกใช้บันทึกคะแนนแล้ว': 'sessionAlreadyUsed',
  'replay ไม่ถูกต้อง': 'invalidReplay',
  'เกมยังไม่จบ': 'gameNotFinished',
};

export function getLocalizedError(error: unknown, language: Language): string {
  const message = error instanceof Error ? error.message : '';
  const key = serverErrorKeys[message] ?? (isErrorKey(message) ? message : 'generic');
  return translations[language].errors[key];
}

function isErrorKey(value: string): value is ErrorKey {
  return Object.prototype.hasOwnProperty.call(translations.th.errors, value);
}
