export type LevelSevenQuadrant = 1 | 2 | 3 | 4;

const normalizeAngle = (angle: number) => ((angle % 360) + 360) % 360;

export function shouldReverseLevelSevenDeciseconds(hourAngle: number, minuteAngle: number): boolean {
  // Angles increase clockwise from 12. In an exact overlap, use the normal reading.
  return normalizeAngle(hourAngle) > normalizeAngle(minuteAngle);
}

export function readLevelSevenDeciseconds(
  physicalValue: number,
  hourAngle: number,
  minuteAngle: number,
  reverseRuleEnabled = false,
): number {
  if (!Number.isInteger(physicalValue) || physicalValue < 0 || physicalValue > 9) {
    throw new RangeError('Decisecond value must be a whole number from 0 to 9.');
  }

  const readCounterclockwise = shouldReverseLevelSevenDeciseconds(hourAngle, minuteAngle) !== reverseRuleEnabled;
  return readCounterclockwise && physicalValue !== 0 ? 10 - physicalValue : physicalValue;
}

export function levelSevenQuadrant(hourAngle: number, decisecondValue: number): LevelSevenQuadrant {
  const physicalQuadrant = Math.floor(normalizeAngle(hourAngle) / 90);
  let firstQuadrant: number;
  let direction: 1 | -1;

  if (decisecondValue === 0) {
    firstQuadrant = 0;
    direction = 1;
  } else if (decisecondValue === 5) {
    firstQuadrant = 3;
    direction = -1;
  } else if (decisecondValue >= 6 && decisecondValue <= 9) {
    firstQuadrant = 2;
    direction = 1;
  } else if (decisecondValue >= 1 && decisecondValue <= 4) {
    firstQuadrant = 1;
    direction = -1;
  } else {
    throw new RangeError('Decisecond value must be from 0 to 9.');
  }

  const offset = direction === 1
    ? physicalQuadrant - firstQuadrant
    : firstQuadrant - physicalQuadrant;
  return (((offset % 4 + 4) % 4) + 1) as LevelSevenQuadrant;
}

export function readLevelSevenMinutes(
  position: number,
  quadrant: LevelSevenQuadrant,
  reverseDirection = false,
): number {
  let reading: number;

  switch (quadrant) {
    case 1:
      reading = position;
      break;
    case 2:
      reading = -position;
      break;
    case 3:
      reading = position - 30;
      break;
    case 4:
      reading = 30 - position;
      break;
  }

  if (reverseDirection) reading = -reading;
  const wrappedReading = ((reading % 60) + 60) % 60;
  return Math.floor(wrappedReading + 1e-9);
}

