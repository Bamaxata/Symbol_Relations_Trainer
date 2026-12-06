import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { applyExtraDecisecondRule } from '@/lib/extra-decisecond-rules';
import { readLevelFiveMinutes, readLevelFiveSeconds } from '@/lib/level-five-rules';
import { levelSixDialIndex, randomLevelSixRules, readLevelSixMinutes, type LevelSixRules } from '@/lib/level-six-rules';
import {
  levelSevenQuadrant,
  readLevelSevenDeciseconds,
  readLevelSevenMinutes,
} from '@/lib/level-seven-rules';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

type Level = 1 | 2 | 3 | 4 | 5 | 6 | 7;
type ClockHand = 'hour' | 'minute' | 'second' | 'decisecond';
type HandRules = { reverse: ClockHand; doubled: ClockHand };
type RuleToggles = { reverse: boolean; multiply: boolean; extraDeciseconds: boolean };
type Timestamp = {
  hour: number;
  minute: number;
  second: number;
  decisecond: number;
  day: number;
  month: number;
};
type Attempt = {
  id: number;
  level: Level;
  answer: string;
  expected: string;
  correct: boolean;
  reaction: number;
};
type HintTarget = 'outer' | 'decisecond' | 'day' | 'month';
type TooltipData = {
  target: HintTarget;
  value: string;
  key: string;
  x: number;
  y: number;
};

const queryClient = new QueryClient();
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const levelDetails: Record<Level, { label: string; fields: number }> = {
  1: { label: 'H / M', fields: 2 },
  2: { label: 'H/M/S/DS', fields: 4 },
  3: { label: 'FULL', fields: 6 },
  4: { label: 'R/M', fields: 6 },
  5: { label: 'RULES', fields: 6 },
  6: { label: 'ORIGIN', fields: 6 },
  7: { label: 'CROSS', fields: 6 },
};
const levelFiveInstruction =
  'L5: If the hour hand is in the left half (6:00–11:59), read the minute hand counterclockwise; in the right half (12:00–5:59), read normally. At decisecond 0, add 15 to the second-hand value; after 59, continue from 0. At decisecond 5, subtract 15; below 0, continue backward from 60. For all other decisecond values, read seconds normally.';
const levelSixInstruction =
  'L6: Minutes: 12:00–2:59 normal; 3:00–5:59 counterclockwise; 6:00–8:59 clockwise from zero at 6; 9:00–11:59 counterclockwise from zero at 6. At decisecond 0, add 15 to seconds; at 5, subtract 15; all other values stay normal (wrap at 60). On small dials, the highlighted tick is zero (Sunday/January): yellow reads clockwise; light blue reads counterclockwise.';
const levelSevenInstruction =
  'L7: Compare the hands’ clockwise angles from 12; the hour angle includes minute, second, and decisecond movement. If the minute hand is farther clockwise, read deciseconds normally; if the hour hand is farther clockwise, read them counterclockwise; at an exact overlap, read normally. Find the hour hand’s physical quadrant (12–3, 3–6, 6–9, 9–12), then number quadrants by decisecond reading: 0 uses the usual order; 5 starts upper-left and counts counterclockwise; 6–9 starts lower-left and counts clockwise; 1–4 starts lower-right and counts counterclockwise. Resulting Q1 reads minutes normally, Q2 counterclockwise, Q3 clockwise from 6, Q4 counterclockwise from 6. For seconds, use the read decisecond value: 0 +15, 5 −15, 6–9 +7, 1–4 −7. Calendar dials keep Level 6 origins.';
const clockHands: ClockHand[] = ['hour', 'minute', 'second', 'decisecond'];
const numericKeys = [7, 8, 9, 4, 5, 6, 1, 2, 3];

type KeyboardInsertKind = 'digit' | 'separator' | 'backspace' | 'token';

function randomHandRules(level: Level = 2): HandRules {
  const shuffled = level === 1 ? clockHands.slice(0, 2) : [...clockHands];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return { reverse: shuffled[0], doubled: shuffled[1] };
}

function randomTimestamp(): Timestamp {
  return {
    hour: Math.floor(Math.random() * 12) + 1,
    minute: Math.floor(Math.random() * 60),
    second: Math.floor(Math.random() * 60),
    decisecond: Math.floor(Math.random() * 10),
    day: Math.floor(Math.random() * 7),
    month: Math.floor(Math.random() * 12) + 1,
  };
}

function handPositions(timestamp: Timestamp): Record<ClockHand, number> {
  return {
    hour: (timestamp.hour % 12) + timestamp.minute / 60 + timestamp.second / 3600 + timestamp.decisecond / 36000,
    minute: timestamp.minute + timestamp.second / 60 + timestamp.decisecond / 600,
    second: timestamp.second + timestamp.decisecond / 10,
    decisecond: timestamp.decisecond,
  };
}

function reverseHandValue(position: number, scale: number, preserveTwelve = false): number {
  const normalizedPosition = ((position % scale) + scale) % scale;
  const reversedPosition = (scale - normalizedPosition) % scale;
  const wholeValue = Math.floor(reversedPosition + 1e-9);
  return preserveTwelve && wholeValue === 0 ? 12 : wholeValue;
}

function formatTimestamp(timestamp: Timestamp, level: Level, handRules: HandRules, toggles: RuleToggles): string {
  const positions = handPositions(timestamp);
  const reverseEnabled = level === 4 || toggles.reverse;
  const multiplyEnabled = level === 4 || toggles.multiply;
  const hourForMinuteRule = reverseEnabled && handRules.reverse === 'hour'
    ? reverseHandValue(positions.hour, 12, true)
    : timestamp.hour;
  const levelSevenHourAngle = positions.hour * 30;
  const levelSevenMinuteAngle = positions.minute * 6;
  const levelSevenDecisecond = level === 7
    ? readLevelSevenDeciseconds(
      positions.decisecond,
      levelSevenHourAngle,
      levelSevenMinuteAngle,
      reverseEnabled && handRules.reverse === 'decisecond',
    )
    : timestamp.decisecond;
  const extraRuleDecisecondValue = level === 7
    ? levelSevenDecisecond
    : reverseEnabled && handRules.reverse === 'decisecond'
      ? reverseHandValue(positions.decisecond, 10)
      : timestamp.decisecond;
  const levelSevenMinuteQuadrant = level === 7
    ? levelSevenQuadrant(levelSevenHourAngle, levelSevenDecisecond)
    : null;
  const formatHandValue = (hand: ClockHand, value: number) => {
    const reversesThisHand = reverseEnabled && handRules.reverse === hand;
    const doublesThisHand = multiplyEnabled && handRules.doubled === hand;
    if (level === 5) {
      if (hand === 'minute') {
        value = readLevelFiveMinutes(positions.minute, hourForMinuteRule, reversesThisHand);
      } else if (hand === 'second') {
        value = readLevelFiveSeconds(value, timestamp.decisecond);
      }
    }
    if (level === 6) {
      if (hand === 'minute') {
        value = readLevelSixMinutes(positions.minute, hourForMinuteRule, reversesThisHand);
      } else if (hand === 'second') {
        value = readLevelFiveSeconds(value, timestamp.decisecond);
      }
    }
    if (level === 7) {
      if (hand === 'minute') {
        value = readLevelSevenMinutes(positions.minute, levelSevenMinuteQuadrant!, reversesThisHand);
      } else if (hand === 'second') {
        value = readLevelFiveSeconds(value, timestamp.decisecond);
      } else if (hand === 'decisecond') {
        value = levelSevenDecisecond;
      }
    }
    const reversesMinuteUsingLevelRule = hand === 'minute' && reversesThisHand && (level === 5 || level === 6 || level === 7);
    const reversesDecisecondUsingLevelRule = hand === 'decisecond' && level === 7;
    if (reversesThisHand && !reversesMinuteUsingLevelRule && !reversesDecisecondUsingLevelRule) {
      if ((level === 5 || level === 6 || level === 7) && hand === 'second') {
        let position = positions.second;
        if (timestamp.decisecond === 0) position += 15;
        if (timestamp.decisecond === 5) position -= 15;
        value = reverseHandValue(position, 60);
      } else {
        const scale = hand === 'hour' ? 12 : hand === 'decisecond' ? 10 : 60;
        value = reverseHandValue(positions[hand], scale, hand === 'hour');
      }
    }
    if (hand === 'second' && toggles.extraDeciseconds && level >= 2) {
      value = applyExtraDecisecondRule(value, extraRuleDecisecondValue);
    }
    if (doublesThisHand) {
      value *= 2;
    }
    return String(value);
  };
  const parts = [
    formatHandValue('hour', timestamp.hour),
    formatHandValue('minute', timestamp.minute),
    formatHandValue('second', timestamp.second),
    formatHandValue('decisecond', timestamp.decisecond),
    days[timestamp.day],
    months[timestamp.month - 1],
  ];
  return parts.slice(0, levelDetails[level].fields).join(' ');
}

function polar(cx: number, cy: number, radius: number, angle: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function handAngles(timestamp: Timestamp, level: Level, levelSixRules: LevelSixRules) {
  const dayIndex = level >= 6 ? levelSixDialIndex(timestamp.day, 7, levelSixRules.day) : timestamp.day;
  const monthIndex = level >= 6 ? levelSixDialIndex(timestamp.month - 1, 12, levelSixRules.month) : timestamp.month - 1;

  return {
    hour: (timestamp.hour % 12) * 30 + timestamp.minute * 0.5 + timestamp.second / 120 + timestamp.decisecond / 1200,
    minute: timestamp.minute * 6 + timestamp.second * 0.1 + timestamp.decisecond * 0.01,
    second: timestamp.second * 6 + timestamp.decisecond * 0.06,
    decisecond: timestamp.decisecond * 36,
    day: dayIndex * (360 / 7),
    month: monthIndex * 30,
  };
}

function DialClock({
  timestamp,
  level,
  handRules,
  levelSixRules,
  reverseRuleEnabled,
  multiplyRuleEnabled,
  onHintHover,
  onHintLeave,
}: {
  timestamp: Timestamp;
  level: Level;
  handRules: HandRules;
  levelSixRules: LevelSixRules;
  reverseRuleEnabled: boolean;
  multiplyRuleEnabled: boolean;
  onHintHover?: (data: TooltipData) => void;
  onHintLeave?: () => void;
}) {
  const angles = handAngles(timestamp, level, levelSixRules);
  const ticks60 = useMemo(() => Array.from({ length: 60 }, (_, index) => index), []);
  const ticks12 = useMemo(() => Array.from({ length: 12 }, (_, index) => index), []);
  const ticks7 = useMemo(() => Array.from({ length: 7 }, (_, index) => index), []);
  const ticks10 = useMemo(() => Array.from({ length: 11 }, (_, index) => index), []);
  const point = (radius: number, angle: number) => polar(300, 300, radius, angle);
  const dayCenter = { x: 198, y: 410 };
  const monthCenter = { x: 402, y: 410 };
  const subPoint = (center: { x: number; y: number }, radius: number, angle: number) => polar(center.x, center.y, radius, angle);
  const hour = point(112, angles.hour);
  const minute = point(190, angles.minute);
  const second = point(252, angles.second);
  const decisecond = point(225, angles.decisecond);
  const handEndpoints: { hand: ClockHand; position: { x: number; y: number } }[] = [
    { hand: 'hour', position: hour },
    { hand: 'minute', position: minute },
    { hand: 'second', position: second },
    { hand: 'decisecond', position: decisecond },
  ];
  const day = subPoint(dayCenter, 48, angles.day);
  const month = subPoint(monthCenter, 48, angles.month);
  const monthLeft = subPoint(monthCenter, 48, angles.month - 1.8);
  const monthRight = subPoint(monthCenter, 48, angles.month + 1.8);
  const reportHover = (event: PointerEvent<SVGCircleElement>, target: HintTarget, center: { x: number; y: number }, divisions: number, formatValue: (index: number) => string) => {
    if (!onHintHover) return;
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const svgX = (event.clientX - rect.left) * (600 / rect.width);
    const svgY = (event.clientY - rect.top) * (600 / rect.height);
    const angle = (Math.atan2(svgY - center.y, svgX - center.x) * 180) / Math.PI + 90;
    const normalizedAngle = (angle + 360) % 360;
    const index = Math.round(normalizedAngle / (360 / divisions)) % divisions;
    const value = formatValue(index);
    onHintHover({ target, value, key: `${target}:${index}`, x: event.clientX, y: event.clientY });
  };

  return (
    <svg
      className="clock-svg"
      viewBox="0 0 600 600"
      role="img"
      aria-label={level === 4
        ? `Clock face. The ${handRules.reverse} hand is read counterclockwise and the ${handRules.doubled} hand is multiplied by two.`
        : level === 5
          ? `Clock face. ${levelFiveInstruction}`
          : level === 6
            ? `Clock face. ${levelSixInstruction}`
            : level === 7
              ? `Clock face. ${levelSevenInstruction}`
              : 'Clock face with independent timestamp hands'}
    >
      <circle className="dial-ring outer" cx="300" cy="300" r="274" />
      <circle className="dial-ring" cx="300" cy="300" r="253" />
      {ticks60.map((tick) => {
        const major = tick % 5 === 0;
        const outer = point(273, tick * 6);
        const inner = point(major ? 257 : 265, tick * 6);
        return <line className={`dial-tick ${major ? 'major' : ''}`} key={`m-${tick}`} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
      })}
      {ticks12.map((tick) => {
        const outer = point(253, tick * 30);
        const inner = point(244, tick * 30);
        return <line className="hour-tick" key={`h-${tick}`} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
      })}
      {level >= 2 && ticks10.map((tick) => {
        const outer = point(150, tick * 36);
        const inner = point(tick % 2 === 0 ? 138 : 143, tick * 36);
        return <line className="decisecond-tick" key={`ds-${tick}`} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
      })}
      {level >= 3 && (
        <>
          <circle className="subdial-ring day-ring" cx={dayCenter.x} cy={dayCenter.y} r="57" />
          <circle className="subdial-ring month-ring" cx={monthCenter.x} cy={monthCenter.y} r="57" />
          {ticks7.map((tick) => {
            const boundary = subPoint(dayCenter, 56, tick * (360 / 7) - 360 / 14);
            return <line className="day-sector" key={`d-${tick}`} x1={dayCenter.x} y1={dayCenter.y} x2={boundary.x} y2={boundary.y} />;
          })}
          {ticks7.map((tick) => {
            const outer = subPoint(dayCenter, 56, tick * (360 / 7));
            const inner = subPoint(dayCenter, 48, tick * (360 / 7));
            const isOrigin = level >= 6 && tick === levelSixRules.day.startIndex;
            const originClass = isOrigin ? `level-six-origin ${levelSixRules.day.direction}` : '';
            return <line className={`sub-tick ${originClass}`} key={`dt-${tick}`} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
          })}
          {ticks12.map((tick) => {
            const outer = subPoint(monthCenter, 57, tick * 30);
            const inner = subPoint(monthCenter, 47, tick * 30);
            const isOrigin = level >= 6 && tick === levelSixRules.month.startIndex;
            const originClass = isOrigin ? `level-six-origin ${levelSixRules.month.direction}` : '';
            return <line className={`month-tick ${originClass}`} key={`mo-${tick}`} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
          })}
          <text className="dial-label sub-label" x={dayCenter.x} y="487">DAY</text>
          <text className="dial-label sub-label" x={monthCenter.x} y="487">MONTH</text>
          <line className="hand hand-day" x1={dayCenter.x} y1={dayCenter.y} x2={day.x} y2={day.y} />
          <line className="hand hand-month" x1={monthCenter.x} y1={monthCenter.y} x2={monthLeft.x} y2={monthLeft.y} />
          <line className="hand hand-month" x1={monthCenter.x} y1={monthCenter.y} x2={monthRight.x} y2={monthRight.y} />
          <circle className="subdial-center" cx={dayCenter.x} cy={dayCenter.y} r="3" />
          <circle className="subdial-center" cx={monthCenter.x} cy={monthCenter.y} r="3" />
        </>
      )}
      <line className="hand hand-hour" x1="300" y1="300" x2={hour.x} y2={hour.y} />
      <line className="hand hand-minute" x1="300" y1="300" x2={minute.x} y2={minute.y} />
      {level >= 2 && <line className="hand hand-second" x1="300" y1="300" x2={second.x} y2={second.y} />}
      {level >= 2 && <line className="hand hand-decisecond" x1="300" y1="300" x2={decisecond.x} y2={decisecond.y} />}
      {handEndpoints.map(({ hand, position }) => {
        const reverseIsActive = level === 4 || reverseRuleEnabled;
        const multiplyIsActive = level === 4 || multiplyRuleEnabled;
        const marker = reverseIsActive && handRules.reverse === hand
          ? 'R'
          : multiplyIsActive && handRules.doubled === hand
            ? 'M'
            : null;
        if (!marker) return null;
        const dx = position.x - 300;
        const dy = position.y - 300;
        const radius = Math.hypot(dx, dy);
        return (
          <text
            className={`hand-marker hand-marker-${hand}`}
            key={hand}
            x={position.x + (dx / radius) * 9}
            y={position.y + (dy / radius) * 9}
            dominantBaseline="middle"
            aria-hidden="true"
          >
            {marker}
          </text>
        );
      })}
      {onHintHover && level === 1 && (
        <circle
          className="hint-hit-area"
          cx="300"
          cy="300"
          r="263"
          onPointerLeave={onHintLeave}
          onPointerMove={(event) => reportHover(event, 'outer', { x: 300, y: 300 }, 60, (index) => String(index))}
        />
      )}
      {onHintHover && level >= 2 && (
        <circle
          className="hint-hit-area"
          cx="300"
          cy="300"
          r="145"
          onPointerLeave={onHintLeave}
          onPointerMove={(event) => reportHover(event, 'decisecond', { x: 300, y: 300 }, 10, (index) => `${index}`)}
        />
      )}
      {onHintHover && level >= 3 && (
        <>
          <circle
            className="hint-hit-area"
            cx={dayCenter.x}
            cy={dayCenter.y}
            r="57"
            onPointerLeave={onHintLeave}
            onPointerMove={(event) => reportHover(event, 'day', dayCenter, 7, (index) => days[index])}
          />
          <circle
            className="hint-hit-area"
            cx={monthCenter.x}
            cy={monthCenter.y}
            r="57"
            onPointerLeave={onHintLeave}
            onPointerMove={(event) => reportHover(event, 'month', monthCenter, 12, (index) => months[index])}
          />
        </>
      )}
      <circle className="dial-center" cx="300" cy="300" r="6" />
      <circle className="dial-center-dot" cx="300" cy="300" r="2" />
    </svg>
  );
}

function MobileKeyboard({
  disabled,
  opacity,
  onKeyPress,
  onOpacityChange,
}: {
  disabled: boolean;
  opacity: number;
  onKeyPress: (value: string, kind: KeyboardInsertKind) => void;
  onOpacityChange: (value: number) => void;
}) {
  return (
    <div
      className="mobile-keyboard"
      data-testid="mobile-keyboard"
      style={{ '--keyboard-opacity': opacity } as CSSProperties}
    >
      <div className="keyboard-groups">
        <section className="keyboard-group number-group" aria-label="Numbers">
          <h3 className="keyboard-group-title">123</h3>
          <div className="number-key-grid">
            {numericKeys.map((number) => (
              <button
                aria-label={`Enter ${number}`}
                className="app-key"
                data-testid={`keyboard-key-number-${number}`}
                disabled={disabled}
                key={number}
                onClick={() => onKeyPress(String(number), 'digit')}
                type="button"
              >
                {number}
              </button>
            ))}
            <button
              aria-label="Enter zero"
              className="app-key"
              data-testid="keyboard-key-number-0"
              disabled={disabled}
              onClick={() => onKeyPress('0', 'digit')}
              type="button"
            >
              0
            </button>
            <button
              aria-label="Insert a space"
              className="app-key utility-key"
              data-testid="keyboard-key-space"
              disabled={disabled}
              onClick={() => onKeyPress(' ', 'separator')}
              type="button"
            >
              ␣
            </button>
            <button
              aria-label="Delete the last character"
              className="app-key utility-key"
              data-testid="keyboard-key-backspace"
              disabled={disabled}
              onClick={() => onKeyPress('', 'backspace')}
              type="button"
            >
              ⌫
            </button>
          </div>
        </section>

        <section className="keyboard-group calendar-group days-group" aria-label="Days of the week">
          <h3 className="keyboard-group-title">Days</h3>
          <div className="calendar-key-grid days-key-grid">
            {days.map((day) => (
              <button
                aria-label={`Enter ${day}`}
                className="app-key calendar-key"
                data-testid={`keyboard-key-day-${day.toLowerCase()}`}
                disabled={disabled}
                key={day}
                onClick={() => onKeyPress(day, 'token')}
                type="button"
              >
                {day}
              </button>
            ))}
          </div>
        </section>

        <section className="keyboard-group calendar-group months-group" aria-label="Months of the year">
          <h3 className="keyboard-group-title">Months</h3>
          <div className="calendar-key-grid months-key-grid">
            {months.map((month) => (
              <button
                aria-label={`Enter ${month}`}
                className="app-key calendar-key"
                data-testid={`keyboard-key-month-${month.toLowerCase()}`}
                disabled={disabled}
                key={month}
                onClick={() => onKeyPress(month, 'token')}
                type="button"
              >
                {month}
              </button>
            ))}
          </div>
        </section>
      </div>

      <label className="keyboard-opacity-control" htmlFor="keyboard-opacity">
        <span>Keyboard opacity</span>
        <input
          aria-label="Keyboard opacity"
          data-testid="keyboard-opacity-slider"
          id="keyboard-opacity"
          max="0.85"
          min="0.15"
          onChange={(event) => onOpacityChange(Number(event.target.value))}
          step="0.05"
          type="range"
          value={opacity}
        />
        <output htmlFor="keyboard-opacity">{Math.round(opacity * 100)}%</output>
      </label>
    </div>
  );
}

function Home() {
  const [level, setLevel] = useState<Level>(2);
  const [timestamp, setTimestamp] = useState(randomTimestamp);
  const [handRules, setHandRules] = useState<HandRules>(randomHandRules);
  const [levelSixRules, setLevelSixRules] = useState(randomLevelSixRules);
  const [reverseRuleEnabled, setReverseRuleEnabled] = useState(false);
  const [multiplyRuleEnabled, setMultiplyRuleEnabled] = useState(false);
  const [extraDecisecondsEnabled, setExtraDecisecondsEnabled] = useState(false);
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const [reaction, setReaction] = useState(0);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [keyboardOpacity, setKeyboardOpacity] = useState(0.4);
  const [onScreenKeyboardEnabled, setOnScreenKeyboardEnabled] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  const startedAt = useRef(performance.now());
  const answerRef = useRef<HTMLInputElement>(null);
  const hintTimer = useRef<number | null>(null);
  const lastHintPoint = useRef<{ key: string; x: number; y: number } | null>(null);
  const [tooltip, setTooltip] = useState<TooltipData & { showValue: boolean } | null>(null);
  const ruleToggles = {
    reverse: reverseRuleEnabled,
    multiply: multiplyRuleEnabled,
    extraDeciseconds: level === 7 || extraDecisecondsEnabled,
  };
  const expected = formatTimestamp(timestamp, level, handRules, ruleToggles);
  const activeRuleInstructions = [
    level !== 4 && reverseRuleEnabled
      ? level >= 5 && level <= 6 && handRules.reverse === 'hour'
        ? 'R: read the hour counterclockwise; on Levels 5–6, choose the minute rule from the reversed hour position.'
        : 'R: read the marked hand counterclockwise; on minutes, flip the built-in level direction.'
      : null,
    level !== 4 && multiplyRuleEnabled
      ? 'M: double the marked hand reading after its level rules.'
      : null,
    level >= 2 && level !== 7 && extraDecisecondsEnabled
      ? 'Extra deciseconds use the read value: 6–9 add 7 seconds; 1–4 subtract 7; 0 and 5 make no extra change. Apply this before M.'
      : null,
  ].filter((instruction): instruction is string => instruction !== null);
  const baseInstruction = level === 4
    ? 'L4: R reads its hand counterclockwise; M doubles its value. Different hands are selected each round.'
    : level === 5
      ? levelFiveInstruction
      : level === 6
        ? levelSixInstruction
        : level === 7
          ? levelSevenInstruction
          : 'Decode only the visible hands. Type the sequence shown below.';
  const showRuleInstructions = level >= 4 || activeRuleInstructions.length > 0;
  const answerFormat = level === 1
    ? '[Hour] [Minute]'
    : level === 2
      ? '[Hour] [Minute] [Second] [Decisecond]'
      : '[Hour] [Minute] [Second] [Decisecond] [Day] [Month]';
  const answerExample = level === 1
    ? '3 15'
    : level === 2
      ? '3 15 42 5'
      : '3 15 42 5 Tue Mar';

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 700px)');
    const updateMobileLayout = () => setIsMobile(mediaQuery.matches);
    updateMobileLayout();
    mediaQuery.addEventListener('change', updateMobileLayout);
    return () => mediaQuery.removeEventListener('change', updateMobileLayout);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!submitted) setReaction(Math.round(performance.now() - startedAt.current));
    }, 50);
    return () => window.clearInterval(timer);
  }, [submitted]);

  useEffect(() => {
    if (!isMobile) answerRef.current?.focus({ preventScroll: true });
  }, [isMobile, level, submitted]);

  useEffect(() => {
    if (level !== 1) {
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
      hintTimer.current = null;
      lastHintPoint.current = null;
      setTooltip(null);
    }
    return () => {
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    };
  }, [level]);

  const handleHintHover = (data: TooltipData) => {
    if (level !== 1) return;
    const previous = lastHintPoint.current;
    const isSamePosition = previous && previous.key === data.key && previous.x === data.x && previous.y === data.y;
    setTooltip((current) => current && current.key === data.key ? { ...current, x: data.x, y: data.y } : { ...data, showValue: false });
    if (isSamePosition) return;
    lastHintPoint.current = { key: data.key, x: data.x, y: data.y };
    if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => {
      setTooltip((current) => current && current.key === data.key ? { ...current, showValue: true } : current);
    }, 2000);
  };

  const handleHintLeave = () => {
    if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    hintTimer.current = null;
    lastHintPoint.current = null;
    setTooltip(null);
  };

  const resetRound = () => {
    setTimestamp(randomTimestamp());
    setHandRules(randomHandRules(level));
    setLevelSixRules(randomLevelSixRules());
    setAnswer('');
    setSubmitted(false);
    setResult(null);
    setReaction(0);
    startedAt.current = performance.now();
    if (!isMobile) window.setTimeout(() => answerRef.current?.focus({ preventScroll: true }), 0);
  };

  const handleKeyboardPress = (value: string, kind: KeyboardInsertKind) => {
    if (submitted) return;
    setAnswer((current) => {
      if (kind === 'backspace') return current.slice(0, -1);
      if (kind === 'separator') {
        const trimmed = current.trimEnd();
        return trimmed ? `${trimmed} ` : '';
      }
      if (kind === 'token') {
        const trimmed = current.trim();
        return trimmed ? `${trimmed} ${value}` : value;
      }

      const trimmed = current.trimEnd();
      const needsSeparator = current === trimmed && /[A-Za-z]{3}$/.test(trimmed);
      return `${current}${needsSeparator ? ' ' : ''}${value}`;
    });
  };

  const submit = () => {
    if (submitted) {
      resetRound();
      return;
    }
    const currentReaction = Math.round(performance.now() - startedAt.current);
    const normalizedAnswer = answer.trim().replace(/\s+/g, ' ');
    const isCorrect = normalizedAnswer.toLowerCase() === expected.toLowerCase();
    setReaction(currentReaction);
    setResult(isCorrect);
    setSubmitted(true);
    setAttempts((current) => [
      { id: Date.now(), level, answer: normalizedAnswer || '—', expected, correct: isCorrect, reaction: currentReaction },
      ...current,
    ].slice(0, 8));
  };

  return (
    <main className={`lab-app ${isMobile && onScreenKeyboardEnabled ? 'mobile-custom-keyboard-active' : ''}`}>
      <div className="lab-shell">
        <header className="topbar">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true" />
            <div>
              <div className="brand-name">SYMBOL RELATIONS</div>
              {isMobile && (
                <button
                  aria-pressed={onScreenKeyboardEnabled}
                  className={`on-screen-keyboard-toggle ${onScreenKeyboardEnabled ? 'active' : ''}`}
                  onClick={() => {
                    if (!onScreenKeyboardEnabled) answerRef.current?.blur();
                    setOnScreenKeyboardEnabled((enabled) => !enabled);
                  }}
                  type="button"
                >
                  <span className="on-screen-keyboard-indicator" aria-hidden="true" />
                  <span>toggle on-screen keyboard</span>
                </button>
              )}
            </div>
          </div>
          <div className="session-readout">
            <div className="eyebrow">session status</div>
            <div className={`session-value ${submitted ? 'waiting' : ''}`}>{submitted ? 'ENTER TO RESET' : 'ACTIVE'}</div>
          </div>
        </header>

        <section className={`complexity-panel level-${level}`} aria-label="Complexity level">
          <div className="panel-label">complexity</div>
          <div className="level-strip">
            {([1, 2, 3, 4, 5, 6, 7] as Level[]).map((item) => (
              <button
                className={`level-button ${level === item ? 'active' : ''}`}
                key={item}
                aria-pressed={level === item}
                onClick={() => {
                  setLevel(item);
                  setHandRules(randomHandRules(item));
                  setLevelSixRules(randomLevelSixRules());
                  setAnswer('');
                  setSubmitted(false);
                  setResult(null);
                  setReaction(0);
                  startedAt.current = performance.now();
                }}
                type="button"
              >
                <span className="level-num">0{item}</span>
                <span className="level-label">L{item} / {levelDetails[item].label}</span>
              </button>
            ))}
          </div>
          <div className={`panel-instruction ${showRuleInstructions ? 'level-rule-instruction' : ''} ${level === 7 ? 'level-seven-instruction' : ''}`}>
            {[baseInstruction, ...activeRuleInstructions].join(' ')}
          </div>
        </section>

        <div className="workspace">
          <section className={`clock-section level-${level}`} aria-label="Clock and reading rules">
            <div className="rule-toolbar" role="group" aria-label="Reading rule controls">
              {level !== 4 && (
                <div className="rule-toggle-row">
                  <button
                    className={`rule-toggle ${reverseRuleEnabled ? 'active' : ''}`}
                    type="button"
                    aria-pressed={reverseRuleEnabled}
                    disabled={submitted}
                    onClick={() => setReverseRuleEnabled((enabled) => !enabled)}
                  >
                    <span className="rule-checkbox" aria-hidden="true" />
                    <span>Reverse rule</span>
                    <span className="rule-code">R</span>
                  </button>
                  <button
                    className={`rule-toggle ${multiplyRuleEnabled ? 'active' : ''}`}
                    type="button"
                    aria-pressed={multiplyRuleEnabled}
                    disabled={submitted}
                    onClick={() => setMultiplyRuleEnabled((enabled) => !enabled)}
                  >
                    <span className="rule-checkbox" aria-hidden="true" />
                    <span>Multiply rule</span>
                    <span className="rule-code">M · ×2</span>
                  </button>
                </div>
              )}
              {level >= 2 && level !== 7 && (
                <div className="rule-toggle-row extra-rule-row">
                  <button
                    className={`rule-toggle extra-rule-toggle ${extraDecisecondsEnabled ? 'active' : ''}`}
                    type="button"
                    aria-pressed={extraDecisecondsEnabled}
                    disabled={submitted}
                    title="When the decisecond hand is at 6–9, add 7 seconds. At 1–4, subtract 7 seconds. At 0 or 5, make no extra change."
                    onClick={() => setExtraDecisecondsEnabled((enabled) => !enabled)}
                  >
                    <span className="rule-checkbox" aria-hidden="true" />
                    <span>Extra deciseconds rule</span>
                  </button>
                </div>
              )}
            </div>
             <div className={`clock-stage ${isMobile && onScreenKeyboardEnabled ? 'clock-stage-keyboard-overlap' : ''}`}>
               <DialClock
                 timestamp={timestamp}
                 level={level}
                handRules={handRules}
                levelSixRules={levelSixRules}
                reverseRuleEnabled={reverseRuleEnabled}
                multiplyRuleEnabled={multiplyRuleEnabled}
                 onHintHover={level === 1 ? handleHintHover : undefined}
                 onHintLeave={level === 1 ? handleHintLeave : undefined}
               />
            </div>
            <div className="clock-legend">
              <span className="legend-item"><span className="legend-line thick" /> hour</span>
              <span className="legend-item"><span className="legend-line" /> minute</span>
              <span className="legend-item"><span className="legend-line red" /> second</span>
              <span className="legend-item"><span className="legend-line dash" /> decisecond</span>
              {level >= 3 && <span className="legend-item">inner: day / month</span>}
               {level === 4 && <span className="legend-item rule-legend"><b>R</b> reverse / <b>M</b> ×2</span>}
               {level >= 6 && (
                 <>
                   <span className="legend-item"><span className="legend-origin clockwise" /> zero / clockwise</span>
                   <span className="legend-item"><span className="legend-origin counterclockwise" /> zero / counterclockwise</span>
                 </>
               )}
            </div>
          </section>

          <section
            className={`answer-section ${isMobile && onScreenKeyboardEnabled ? 'mobile-keyboard-dock' : ''}`}
            aria-labelledby="answer-heading"
            style={isMobile && onScreenKeyboardEnabled ? { '--keyboard-opacity': keyboardOpacity } as CSSProperties : undefined}
          >
            <div className="section-head">
              <div>
                <div className="eyebrow">02 / response</div>
                <h2 className="section-title" id="answer-heading">Enter the relation</h2>
              </div>
              <div className="section-index mono">T+{String(reaction).padStart(5, '0')} ms</div>
            </div>
            <div className="format-block">
              <span className="format-label">required sequence</span>
              <code>{answerFormat}</code>
              <span className="format-example">example: {answerExample}</span>
            </div>
            <form className="answer-form" autoComplete="off" onSubmit={(event) => { event.preventDefault(); submit(); }}>
              <label className="single-input-label" htmlFor="sequence-answer">answer sequence</label>
              <input
                ref={answerRef}
                className="sequence-input"
                autoCapitalize="off"
                autoComplete="off"
                id="sequence-answer"
                inputMode={isMobile && onScreenKeyboardEnabled ? 'none' : 'text'}
                readOnly={submitted || (isMobile && onScreenKeyboardEnabled)}
                onChange={(event) => setAnswer(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                }}
                placeholder={answerExample}
                spellCheck={false}
                data-testid="input-answer-sequence"
                value={answer}
              />
              <div className="answer-footer">
                <button className={`submit-button ${submitted ? 'advance' : ''}`} data-testid="button-submit-answer" type="submit">
                  {submitted ? (isMobile ? 'Next task' : 'Press Enter for next') : 'Submit'}
                </button>
                <p className="key-hint">Enter submits. Enter again clears and generates.</p>
                {submitted && result !== null && (
                  <div className={`feedback ${result ? 'correct' : 'incorrect'}`} role="status">
                    <div>
                      <div className="feedback-label">{result ? 'Correct' : 'Incorrect'}</div>
                      {!result && <p className="feedback-detail">True: <strong>{expected}</strong></p>}
                    </div>
                    <div className="feedback-time">{reaction} ms</div>
                  </div>
                )}
              </div>
              {isMobile && onScreenKeyboardEnabled && (
                <MobileKeyboard
                  disabled={submitted}
                  onKeyPress={handleKeyboardPress}
                  onOpacityChange={setKeyboardOpacity}
                  opacity={keyboardOpacity}
                />
              )}
            </form>
          </section>
        </div>

        <section className="log-section" aria-labelledby="log-heading">
          <div className="log-head">
            <h2 className="log-title" id="log-heading">Reaction log</h2>
            <span className="log-count">{String(attempts.length).padStart(2, '0')} / 08 retained</span>
          </div>
          <div className="log-table">
            <div className="log-row header"><span>Seq.</span><span>Level</span><span>Result</span><span>Response / true value</span><span>Reaction</span></div>
            {attempts.length === 0 ? (
              <div className="empty-log">No attempts recorded.</div>
            ) : attempts.map((attempt, index) => (
              <div className="log-row" key={attempt.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <span>L{attempt.level}</span>
                <span className={attempt.correct ? 'result-correct' : 'result-incorrect'}>{attempt.correct ? 'CORRECT' : 'INCORRECT'}</span>
                <span>{attempt.answer}{!attempt.correct && <span className="log-true"> / {attempt.expected}</span>}</span>
                <span>{attempt.reaction} ms</span>
              </div>
            ))}
          </div>
        </section>
      </div>
      {tooltip && level === 1 && (
        <div
          className="clock-tooltip"
          role="status"
          style={{ left: tooltip.x + 14, top: tooltip.y + 14 }}
        >
          <span>
            {tooltip.target === 'outer' && 'Minutes / Seconds'}
            {tooltip.target === 'decisecond' && 'Deciseconds Scale'}
            {tooltip.target === 'day' && 'Days of the Week'}
            {tooltip.target === 'month' && 'Months of the Year'}
          </span>
          {tooltip.showValue && <strong>Value: {tooltip.value}</strong>}
        </div>
      )}
    </main>
  );
}

function Router() {
  return <RoutedErrorBoundary><Switch><Route path="/" component={Home} /><Route component={NotFound} /></Switch></RoutedErrorBoundary>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;