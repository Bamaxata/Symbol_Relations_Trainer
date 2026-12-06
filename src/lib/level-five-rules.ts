export function shouldReverseLevelFiveMinutes(hourValue: number): boolean {
  return hourValue >= 6 && hourValue <= 11;
}

export function readLevelFiveMinutes(position: number, hourValue: number, reverseDirection = false): number {
  const readCounterclockwise = shouldReverseLevelFiveMinutes(hourValue) !== reverseDirection;
  const reading = readCounterclockwise ? -position : position;
  const wrappedReading = ((reading % 60) + 60) % 60;
  return Math.floor(wrappedReading + 1e-9);
}

export function readLevelFiveSeconds(secondValue: number, decisecondValue: number): number {
  switch (decisecondValue) {
    case 0:
      return (secondValue + 15) % 60;
    case 5:
      return (secondValue + 45) % 60;
    default:
      return secondValue;
  }
}