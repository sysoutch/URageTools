const DEFAULTS = {
  playerNames: ['Player 1', 'CPU'],
  targetScore: 10000,
  numDice: 6,
  cpuEnabled: true,
  cpuCount: 1,
  aiDifficulty: 'safe',
  enableInheritance: true,
  enableHotDice: true,
  enableEndgameChase: true,
  straightValue: 1000,
  kindMode: 'add',
  cpuMinDelay: 2000,
  cpuMaxDelay: 8000,
  cpuKnockMinDelay: 4000,
  cpuKnockMaxDelay: 15000,
};

function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('dice5-settings') || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

let Rules = getSettings();
