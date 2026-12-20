// Chance to roll nothing, and what a good roll brings on average, by number of dice.
const BUST = [1, .667, .444, .278, .157, .077, .023];
const GAIN = [0, 75, 95, 130, 190, 270, 390];
const NERVE = { safe: .82, gambler: 1.12 };

const rollValue = (points, dice) => (1 - BUST[dice]) * (points + GAIN[dice]);

/** Picks the dice to keep and whether to go on. toBeat is the leader's score in the last round. */
function chooseMove(dice, turnPoints, total, toBeat) {
  const nerve = NERVE[Rules.aiDifficulty] || 1;
  let best = null;
  for (let mask = 1; mask < 1 << dice.length; mask++) {
    const picked = dice.map((_, i) => i).filter(i => mask >> i & 1);
    const values = picked.map(i => dice[i]);
    if (!isScoring(values)) continue;
    const points = turnPoints + getScore(values);
    const left = dice.length - picked.length || (Rules.enableHotDice ? Rules.numDice : 0);
    const goOn = left ? rollValue(points, left) * nerve : 0;
    const enough = toBeat === null ? total + points >= Rules.targetScore : total + points > toBeat;
    const roll = left > 0 && (toBeat === null ? !enough && goOn > points : !enough);
    const worth = enough ? 1e6 + points : toBeat === null ? Math.max(points, goOn) : goOn;
    if (!best || worth > best.worth) best = { picked, roll, worth };
  }
  return best;
}

const wantsInheritance = ({ points, dice }) => rollValue(points, dice) > rollValue(0, Rules.numDice) + 100;

function thinkingTime(straight) {
  const [a, b] = straight ? [Rules.cpuKnockMinDelay, Rules.cpuKnockMaxDelay] : [Rules.cpuMinDelay, Rules.cpuMaxDelay];
  return Math.min(a, b) + Math.random() * Math.abs(b - a);
}
