export function applyExtraDecisecondRule(secondValue: number, readDecisecondValue: number): number {
  if (!Number.isInteger(readDecisecondValue) || readDecisecondValue < 0 || readDecisecondValue > 9) {
    throw new RangeError('Read decisecond value must be a whole number from 0 to 9.');
  }

  if (readDecisecondValue >= 6) return (secondValue + 7) % 60;
  if (readDecisecondValue >= 1 && readDecisecondValue <= 4) return (secondValue + 53) % 60;
  return secondValue;
}
