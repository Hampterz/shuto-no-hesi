import { KRILLION_RAW_QUESTIONS, KrillionRawQuestion } from './krillionData';
import { RoadHazardOptions, getSafeLaneRangeAtZ, isLaneBlockedByRoadHazard } from './roadLayout';
import {
  KrillionOutcome,
  KrillionPlayerScore,
  KrillionSyncState,
  KrillionTier,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PlayerInput,
  PlayerPhysicsState,
  laneToX,
} from './types';

export const KRILLION_TURN_DURATION_SEC = 10;
export const KRILLION_ROUND_DURATION_SEC = 120;
export const KRILLION_QUESTION_DURATION_SEC = 30;
export const KRILLION_FIRST_DELAY_SEC = 24;
export const KRILLION_COOLDOWN_SEC = 52;
export const KRILLION_ROUND_HEARTS = 3;
export const KRILLION_NO_POP_BONUS = 150;

/** Scale total round duration dynamically with the per-player turn timer (base 120s at 10s turn) */
export function computeKrillionRoundDurationSec(turnSec: number): number {
  const clampedTurn = Math.max(5, Math.min(20, Math.round(turnSec)));
  return Math.max(90, clampedTurn * 12);
}

/** Scale per-question dedicated window with the per-player turn timer (base 30s at 10s turn) */
export function computeKrillionQuestionDurationSec(turnSec: number): number {
  const clampedTurn = Math.max(5, Math.min(20, Math.round(turnSec)));
  return Math.max(24, clampedTurn * 3);
}

export const KRILLION_TIER_META: Record<
  KrillionTier,
  { label: string; points: number; color: string }
> = {
  surface: { label: 'SURFACE', points: 100, color: '#94a3b8' },
  reef: { label: 'CORAL REEF', points: 180, color: '#38bdf8' },
  twilight: { label: 'TWILIGHT', points: 275, color: '#818cf8' },
  midnight: { label: 'MIDNIGHT', points: 390, color: '#c084fc' },
  abyssal: { label: 'ABYSSAL', points: 540, color: '#f472b6' },
  krillion: { label: 'ONE IN A KRILLION!', points: 750, color: '#fde047' },
};

export interface KrillionIndexedQuestion extends KrillionRawQuestion {
  lookupIndex: Record<string, string>;
}

export function normalizeKrillionText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function maxAllowedEdits(word: string): number {
  const n = word.length;
  if (n <= 4) return 0; // Short words must be exact (blocks cat -> bat)
  if (n <= 7) return 1; // Single typo or transposition (giutar -> guitar)
  return 2; // Up to 2 typos for longer words (hurdy gurdi -> hurdy-gurdy)
}

/**
 * Optimal String Alignment / Damerau-Levenshtein distance:
 * counts swapped adjacent letters (e.g. "giutar" -> "guitar") as 1 edit.
 */
export function damerauLevenshtein(a: string, b: string, scoreCutoff?: number): number {
  const la = a.length;
  const lb = b.length;
  if (scoreCutoff !== undefined && Math.abs(la - lb) > scoreCutoff) {
    return scoreCutoff + 1;
  }
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = Infinity;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const bj = b.charCodeAt(j - 1);
      const cost = ai === bj ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && ai === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === bj) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // adjacent transposition = 1 edit
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (scoreCutoff !== undefined && rowMin > scoreCutoff) {
      return scoreCutoff + 1;
    }
  }
  return dp[la][lb];
}

export function buildLookupIndex(question: KrillionRawQuestion): Record<string, string> {
  const idx: Record<string, string> = {};
  for (const [canonicalKey, meta] of Object.entries(question.answers)) {
    const normKey = normalizeKrillionText(canonicalKey);
    if (normKey) idx[normKey] = canonicalKey;
    const normDisplay = normalizeKrillionText(meta.display);
    if (normDisplay) idx[normDisplay] = canonicalKey;
    if (Array.isArray(meta.aliases)) {
      for (const alias of meta.aliases) {
        const normAlias = normalizeKrillionText(alias);
        if (normAlias && !(normAlias in idx)) {
          idx[normAlias] = canonicalKey;
        }
      }
    }
  }
  return idx;
}

export const KRILLION_QUESTIONS: KrillionIndexedQuestion[] = KRILLION_RAW_QUESTIONS.map((q) => ({
  ...q,
  lookupIndex: buildLookupIndex(q),
}));

export function pickNextKrillionQuestion(
  usedIds: string[] = [],
  rand: () => number = Math.random
): KrillionIndexedQuestion {
  const unused = KRILLION_QUESTIONS.filter((q) => !usedIds.includes(q.id));
  const pool = unused.length > 0 ? unused : KRILLION_QUESTIONS;
  return pool[Math.floor(rand() * pool.length)];
}

export function getKrillionQuestionById(id: string): KrillionIndexedQuestion | undefined {
  return KRILLION_QUESTIONS.find((q) => q.id === id);
}

export function pickKrillionQuestion(roundNumber: number, rand: () => number = Math.random): KrillionIndexedQuestion {
  const pool = KRILLION_QUESTIONS;
  const idx = Math.floor(rand() * pool.length + roundNumber) % pool.length;
  return pool[idx];
}

export interface KrillionVerifyResult {
  valid: boolean;
  autocorrected?: boolean;
  edits?: number;
  typed?: string;
  matched?: string;
  canonicalKey?: string;
  rarity?: number;
  tier?: KrillionTier;
  points?: number;
  reason?: 'empty' | 'exact_required' | 'too_short_for_autocorrect' | 'ambiguous_typo' | 'no_match';
}

export function verifyKrillionAnswer(
  userInput: string,
  question: KrillionRawQuestion,
  lookupIndex: Record<string, string>
): KrillionVerifyResult {
  const cleaned = normalizeKrillionText(userInput);
  if (!cleaned) {
    return { valid: false, reason: 'empty' };
  }

  // 1. Exact or alias match (instant O(1))
  if (cleaned in lookupIndex) {
    const canonicalKey = lookupIndex[cleaned];
    const meta = question.answers[canonicalKey];
    const tierMeta = KRILLION_TIER_META[meta.tier] ?? KRILLION_TIER_META.surface;
    return {
      valid: true,
      autocorrected: false,
      typed: userInput,
      matched: meta.display,
      canonicalKey,
      rarity: meta.rarity,
      tier: meta.tier,
      points: tierMeta.points,
    };
  }

  // 2. Never autocorrect spelling/pattern prompts (e.g., "Q without U")
  if (question.source === 'lexical') {
    return { valid: false, reason: 'exact_required' };
  }

  const maxEdits = maxAllowedEdits(cleaned);
  if (maxEdits === 0) {
    return { valid: false, reason: 'too_short_for_autocorrect' };
  }

  // 3. Search candidates within the strict edit budget
  let bestDist = maxEdits + 1;
  const bestCanonicals = new Set<string>();

  for (const [candidate, canonicalKey] of Object.entries(lookupIndex)) {
    if (Math.abs(candidate.length - cleaned.length) > maxEdits) {
      continue;
    }
    // First-letter lock for shorter words (< 8 chars)
    if (cleaned.length < 8 && candidate[0] !== cleaned[0]) {
      continue;
    }
    const dist = damerauLevenshtein(cleaned, candidate, maxEdits);
    if (dist <= maxEdits) {
      if (dist < bestDist) {
        bestDist = dist;
        bestCanonicals.clear();
        bestCanonicals.add(canonicalKey);
      } else if (dist === bestDist) {
        bestCanonicals.add(canonicalKey);
      }
    }
  }

  // 4. Accept only if there is a single unambiguous closest answer
  if (bestCanonicals.size === 1) {
    const canonicalKey = bestCanonicals.values().next().value as string;
    const meta = question.answers[canonicalKey];
    const tierMeta = KRILLION_TIER_META[meta.tier] ?? KRILLION_TIER_META.surface;
    return {
      valid: true,
      autocorrected: true,
      edits: bestDist,
      typed: userInput,
      matched: meta.display,
      canonicalKey,
      rarity: meta.rarity,
      tier: meta.tier,
      points: tierMeta.points,
    };
  }

  if (bestCanonicals.size > 1) {
    return { valid: false, reason: 'ambiguous_typo' };
  }

  return { valid: false, reason: 'no_match' };
}

export function advanceKrillionTurn(kr: KrillionSyncState): boolean {
  if (!kr.scores || kr.scores.length === 0) return false;
  const alive = kr.scores.filter((s) => s.heartsLeft > 0);
  if (alive.length === 0) return false;
  // In multi-shrimp rounds, end early if only 1 survivor remains after at least 1 turn
  if (kr.scores.length > 1 && alive.length <= 1 && kr.turnIndex > 0) {
    return false;
  }

  const curIdx = kr.scores.findIndex((s) => s.id === kr.turnPlayerId);
  let nextPlayer: KrillionPlayerScore | null = null;
  for (let offset = 1; offset <= kr.scores.length; offset++) {
    const cand = kr.scores[(Math.max(0, curIdx) + offset) % kr.scores.length];
    if (cand.heartsLeft > 0) {
      nextPlayer = cand;
      break;
    }
  }
  if (!nextPlayer) return false;

  if (curIdx >= 0 && kr.scores[curIdx]) {
    kr.scores[curIdx].liveTyping = '';
  }
  nextPlayer.liveTyping = '';
  nextPlayer.lastAnswer = undefined;
  nextPlayer.lastTier = undefined;

  // If the current question's dedicated time window has expired and this turn just finished, rotate to a new question!
  if (kr.questionRemainingSec !== undefined && kr.questionRemainingSec <= 0) {
    const usedIds = kr.usedQuestionIds ?? [kr.questionId];
    const nextQ = pickNextKrillionQuestion(usedIds);
    if (!kr.usedQuestionIds) kr.usedQuestionIds = [kr.questionId];
    if (!kr.usedQuestionIds.includes(nextQ.id)) {
      kr.usedQuestionIds.push(nextQ.id);
    } else if (kr.usedQuestionIds.length >= KRILLION_QUESTIONS.length) {
      kr.usedQuestionIds = [nextQ.id];
    }
    kr.questionId = nextQ.id;
    kr.prompt = nextQ.prompt;
    kr.source = nextQ.source;
    kr.questionNumber = (kr.questionNumber ?? 1) + 1;
    kr.questionRemainingSec = kr.questionTotalSec ?? KRILLION_QUESTION_DURATION_SEC;
    kr.usedAnswers = [];
    for (const sc of kr.scores) {
      sc.liveTyping = '';
      sc.lastAnswer = undefined;
      sc.lastTier = undefined;
    }
  }

  kr.turnPlayerId = nextPlayer.id;
  kr.turnRemainingSec = kr.turnTotalSec || KRILLION_TURN_DURATION_SEC;
  kr.turnIndex += 1;
  return true;
}

export function pickKrillionBotAnswer(
  question: KrillionRawQuestion,
  usedAnswers: string[],
  rand: () => number = Math.random
): { canonicalKey: string; display: string; tier: KrillionTier; points: number } | null {
  const candidates = Object.entries(question.answers).filter(
    ([key, meta]) => !usedAnswers.includes(key) && meta.rarity <= 78
  );
  const pool =
    candidates.length > 0
      ? candidates
      : Object.entries(question.answers).filter(([key]) => !usedAnswers.includes(key));
  if (pool.length === 0) return null;
  const [canonicalKey, meta] = pool[Math.floor(rand() * pool.length)];
  const tierMeta = KRILLION_TIER_META[meta.tier] ?? KRILLION_TIER_META.surface;
  return {
    canonicalKey,
    display: meta.display,
    tier: meta.tier,
    points: tierMeta.points,
  };
}

export function evaluateKrillionOutcomes(
  scores: KrillionPlayerScore[],
  isMultiplayer: boolean
): {
  winnerName: string;
  winnerScore: number;
  outcomesById: Record<string, KrillionOutcome>;
} {
  const outcomesById: Record<string, KrillionOutcome> = {};
  if (scores.length === 0) {
    return { winnerName: '', winnerScore: 0, outcomesById };
  }

  const ranked = [...scores].sort((a, b) => b.score - a.score || b.heartsLeft - a.heartsLeft);
  const top = ranked[0];

  if (!isMultiplayer || scores.length === 1) {
    const p = ranked[0];
    if (p.heartsLeft <= 0 || p.score <= 0) {
      outcomesById[p.id] = 'penalty';
    } else if (p.score >= 420) {
      outcomesById[p.id] = 'buff_major';
    } else if (p.score >= 150) {
      outcomesById[p.id] = 'buff_minor';
    } else {
      outcomesById[p.id] = 'penalty';
    }
    return { winnerName: p.name, winnerScore: p.score, outcomesById };
  }

  for (let i = 0; i < ranked.length; i++) {
    const p = ranked[i];
    if (p.heartsLeft <= 0 || p.score <= 0) {
      outcomesById[p.id] = 'penalty';
    } else if (i === 0 && top.score > 0) {
      outcomesById[p.id] = 'buff_major';
    } else if (i === ranked.length - 1 && p.score < top.score * 0.45) {
      outcomesById[p.id] = 'penalty';
    } else if (p.score >= 180) {
      outcomesById[p.id] = 'buff_minor';
    } else {
      outcomesById[p.id] = 'penalty';
    }
  }

  return {
    winnerName: top.name,
    winnerScore: top.score,
    outcomesById,
  };
}

/**
 * Safe Highway Cruise Autopilot while players type their Krillion Puffer Party answers:
 * gently slows down to ~86 km/h, avoids JCT dividers / construction zones, and steers around traffic ahead.
 */
export function computeKrillionAutopilotInput(
  player: PlayerPhysicsState,
  npcs: NpcVehicle[],
  mapId: MapId,
  hazardOpts?: RoadHazardOptions
): PlayerInput {
  const [minLane, maxLane] = getSafeLaneRangeAtZ(player.z, 130, mapId, hazardOpts);
  let bestLane = Math.max(minLane, Math.min(maxLane, player.currentLane));
  let bestScore = -Infinity;

  for (let l = minLane; l <= maxLane; l++) {
    if (isLaneBlockedByRoadHazard(l, player.z, 135, mapId, hazardOpts)) continue;
    let nearestAhead = 200;
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc.isOncoming) continue;
      if (npc.lane === l || npc.targetLane === l) {
        const dz = npc.z - player.z;
        if (dz > -6 && dz < nearestAhead) {
          nearestAhead = dz;
        }
      }
    }
    const laneCost = Math.abs(l - player.currentLane) * 14;
    const score = nearestAhead - laneCost;
    if (score > bestScore) {
      bestScore = score;
      bestLane = l;
    }
  }

  const targetX = laneToX(bestLane);
  const dx = targetX - player.x;
  const steerAxis = Math.max(-0.75, Math.min(0.75, dx * 0.42));

  // Check immediate vehicle ahead in current lane to cruise safely without rear-ending
  let minAheadDist = Infinity;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.isOncoming) continue;
    const dz = npc.z - player.z - NPC_DIMENSIONS[npc.type].length * 0.5;
    if (dz > 0 && dz < minAheadDist && Math.abs(npc.x - player.x) < 2.2) {
      minAheadDist = dz;
    }
  }

  const targetCruiseKmh = minAheadDist < 26 ? 62 : 86;
  const shouldBrake = player.speedKmh > targetCruiseKmh + 8 || minAheadDist < 16;
  const shouldThrottle = !shouldBrake && player.speedKmh < targetCruiseKmh;

  return {
    throttle: shouldThrottle,
    brake: shouldBrake,
    left: steerAxis < -0.06,
    right: steerAxis > 0.06,
    steerAxis,
    boost: false,
    handbrake: false,
    highBeams: false,
  };
}
