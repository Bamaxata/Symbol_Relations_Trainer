export type LevelSixDirection = 'clockwise' | 'counterclockwise';

export type LevelSixDialRule = {
  startIndex: number;
  direction: LevelSixDirection;
};

export type LevelSixRules = {
  day: LevelSixDialRule;
  month: LevelSixDialRule;
};

function randomDialRule(divisions: number): LevelSixDialRule {
  return {
    startIndex: Math.floor(Math.random() * divisions),
    direction: Math.random() < 0.5 ? 'clockwise' : 'counterclockwise',
  };
}

export function randomLevelSixRules(): LevelSixRules {
  return {
    day: randomDialRule(7),
    month: randomDialRule(12),
  };
}

export function levelSixDialIndex(valueIndex: number, divisions: number, rule: LevelSixDialRule): number {
  if (!Number.isInteger(valueIndex) || !Number.isInteger(divisions) || divisions < 1) {
    throw new RangeError('Calendar dial values and division count must be whole numbers.');
  }

  const direction = rule.direction === 'clockwise' ? 1 : -1;
  return ((rule.startIndex + direction * valueIndex) % divisions + divisions) % divisions;
}

export function readLevelSixMinutes(position: number, hourValue: number, reverseDirection = false): number {
  let reading: number;

  if (hourValue === 12 || (hourValue >= 1 && hourValue <= 2)) {
    reading = position;
  } else if (hourValue >= 3 && hourValue <= 5) {
    reading = -position;
  } else if (hourValue >= 6 && hourValue <= 8) {
    reading = position - 30;
  } else if (hourValue >= 9 && hourValue <= 11) {
    reading = 30 - position;
  } else {
    throw new RangeError('Hour value must be between 1 and 12.');
  }

  if (reverseDirection) reading = -reading;
  const wrappedReading = ((reading % 60) + 60) % 60;
  return Math.floor(wrappedReading + 1e-9);
}
