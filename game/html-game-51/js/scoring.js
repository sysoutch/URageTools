function countValues(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] || 0) + 1;
  return counts;
}

const hasStraight = values => values.length === 6 && new Set(values).size === 6;

function getScore(values) {
  if (hasStraight(values)) return Rules.straightValue;
  let score = 0;
  for (const [key, count] of Object.entries(countValues(values))) {
    const value = Number(key);
    if (count >= 3) {
      const three = value === 1 ? 1000 : value * 100;
      score += Rules.kindMode === 'double' ? three * 2 ** (count - 3) : three * (count - 2);
    } else if (value === 1) score += count * 100;
    else if (value === 5) score += count * 50;
  }
  return score;
}

/** A selection may only hold dice that score. */
function isScoring(values) {
  if (!values.length) return false;
  return hasStraight(values) || Object.entries(countValues(values)).every(([value, count]) => value === '1' || value === '5' || count >= 3);
}

/** Which of the rolled dice can score at all. */
function scoringDice(values) {
  const counts = countValues(values), straight = hasStraight(values);
  return values.map(value => straight || value === 1 || value === 5 || counts[value] >= 3);
}
