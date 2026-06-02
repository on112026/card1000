// ============================================
// HandEvaluator - Advanced hand evaluation for Thousand
// Uses weighted factors for better bot decisions
// ============================================

import { Card, Suit, Rank, MARRIAGE_POINTS, GameState, PlayerState } from './types.js';
import { getCardsOfSuit, hasSuit } from './deck.js';

// Suit order for iteration
const SUITS: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];

// Rank order for sorting (higher = better)
const RANK_ORDER: Record<Rank, number> = {
  '9': 0,
  'J': 1,
  'Q': 2,
  'K': 3,
  '10': 4,
  'A': 5
};

// Card values for basic scoring
const CARD_POINTS: Record<Rank, number> = {
  '9': 0,
  'J': 2,
  'Q': 3,
  'K': 4,
  '10': 10,
  'A': 11
};

/**
 * Detailed hand evaluation result
 */
export interface HandEvaluation {
  totalScore: number;                    // Overall hand strength
  suitEvaluations: Map<Suit, SuitEvaluation>;  // Per-suit evaluation
  marriageScore: number;                 // Points from marriages
  marriageCount: number;                 // Number of marriages
  positionBonus: number;                 // Bonus based on table position
  talonExpected: number;                 // Expected points from talon
  risk: number;                          // Risk factor (0-100)
  trickTakingPotential: number;          // Estimated tricks we can take
}

/**
 * Evaluation of a single suit
 */
export interface SuitEvaluation {
  suit: Suit;
  length: number;           // Number of cards in suit
  score: number;            // Total suit score
  isTrump: boolean;         // Is this the trump suit?
  hasAce: boolean;
  hasTen: boolean;
  hasKing: boolean;
  hasQueen: boolean;
  hasJack: boolean;
  hasNine: boolean;
  topSequence: number;      // Count of top cards in sequence (A,10,K,Q,J)
  controlPoints: number;    // Points for controlling the suit
  longSuitBonus: number;    // Bonus for length >= 4
}

/**
 * Evaluate a single suit - core scoring function
 * Returns score based on length, control, and sequence
 */
export function evaluateSuit(hand: Card[], suit: Suit, isTrump: boolean = false): SuitEvaluation {
  const cards = getCardsOfSuit(hand, suit).sort((a, b) => RANK_ORDER[b.rank] - RANK_ORDER[a.rank]);
  
  const hasAce = cards.some(c => c.rank === 'A');
  const hasTen = cards.some(c => c.rank === '10');
  const hasKing = cards.some(c => c.rank === 'K');
  const hasQueen = cards.some(c => c.rank === 'Q');
  const hasJack = cards.some(c => c.rank === 'J');
  const hasNine = cards.some(c => c.rank === '9');

  let score = 0;
  const length = cards.length;

  // 1. Length score (very important for long suits)
  score += length * 8;

  // 2. Control cards - highest impact
  if (hasAce) score += 35;
  if (hasTen) score += 25;
  if (hasKing) score += 22;
  if (hasQueen) score += 15;

  // 3. Top sequence bonus (A, 10, K, Q, J - consecutive high cards)
  const topSequence = countTopSequence(cards);
  score += topSequence * 12;

  // 4. Long suit bonus (length >= 4 = potential for long runs)
  let longSuitBonus = 0;
  if (length >= 4) longSuitBonus += 25;
  if (length >= 5) longSuitBonus += 18;
  if (length >= 6) longSuitBonus += 12;

  // 5. Trump multiplier (trumps are much more valuable)
  if (isTrump) {
    score *= 1.6;
    longSuitBonus *= 1.5;
  }

  // Calculate control points
  let controlPoints = 0;
  if (hasAce) controlPoints += 35;
  if (hasTen) controlPoints += 25;
  if (hasKing && hasQueen) controlPoints += 15; // Marriage potential

  return {
    suit,
    length,
    score: Math.round(score),
    isTrump,
    hasAce,
    hasTen,
    hasKing,
    hasQueen,
    hasJack,
    hasNine,
    topSequence,
    controlPoints,
    longSuitBonus: Math.round(longSuitBonus)
  };
}

/**
 * Count top sequence (A, 10, K, Q, J present in order)
 */
function countTopSequence(cards: Card[]): number {
  const ranks = cards.map(c => c.rank);
  let sequence = 0;
  
  if (ranks.includes('A')) sequence++;
  if (ranks.includes('10')) sequence++;
  if (ranks.includes('K')) sequence++;
  if (ranks.includes('Q')) sequence++;
  if (ranks.includes('J')) sequence++;
  
  // Bonus for having 4+ of these top cards
  if (sequence >= 4) return sequence + 2;
  if (sequence >= 3) return sequence + 1;
  
  return sequence;
}

/**
 * Evaluate marriages in hand - most important feature of Thousand
 * Returns score with control bonuses
 */
export function evaluateMarriages(hand: Card[]): { score: number; count: number; withControl: number[] } {
  let score = 0;
  let count = 0;
  const withControl: number[] = []; // Which suits have marriage + control

  for (const suit of SUITS) {
    const suitCards = getCardsOfSuit(hand, suit);
    const hasKing = suitCards.some(c => c.rank === 'K');
    const hasQueen = suitCards.some(c => c.rank === 'Q');
    const hasAce = suitCards.some(c => c.rank === 'A');
    const hasTen = suitCards.some(c => c.rank === '10');

    if (hasKing && hasQueen) {
      // Base marriage value
      const marriageValue = getMarriageValue(suit);
      score += Math.round(marriageValue * 1.8); // High weight - guaranteed points!
      count++;

      // Bonus for having control (Ace or 10) in the suit
      if (hasAce || hasTen) {
        score += 30;
        withControl.push(SUITS.indexOf(suit));
      }
    }
  }

  return { score, count, withControl };
}

/**
 * Get marriage points value for a suit
 */
function getMarriageValue(suit: Suit): number {
  return MARRIAGE_POINTS[suit];
}

/**
 * Calculate expected talon (draw) value
 * Estimates points from the 3 talon cards
 */
export function calculateTalonExpectation(talon: Card[], hand: Card[]): number {
  if (talon.length === 0) return 0;

  let points = 0;

  // Basic card points
  for (const card of talon) {
    points += CARD_POINTS[card.rank];
  }

  // Marriage potential if K+Q in talon
  for (const suit of SUITS) {
    const talonSuitCards = getCardsOfSuit(talon, suit);
    const handSuitCards = getCardsOfSuit(hand, suit);
    
    const talonHasKing = talonSuitCards.some(c => c.rank === 'K');
    const talonHasQueen = talonSuitCards.some(c => c.rank === 'Q');
    const handHasKing = handSuitCards.some(c => c.rank === 'K');
    const handHasQueen = handSuitCards.some(c => c.rank === 'Q');

    // If talon has one and hand has other - marriage!
    if ((talonHasKing && handHasQueen) || (talonHasQueen && handHasKing)) {
      points += Math.round(MARRIAGE_POINTS[suit] * 1.8);
    }
  }

  // Small bonus for having 2+ talon cards be useful (not 9s)
  const usefulCards = talon.filter(c => c.rank !== '9').length;
  if (usefulCards >= 2) points += 10;

  return points;
}

/**
 * Calculate position bonus based on table position
 * First player (0) has advantage of leading
 * Last player (2 in 3-player) has advantage of seeing cards
 */
export function calculatePositionBonus(
  playerIndex: number,
  dealerIndex: number,
  numPlayers: number
): number {
  // First to act gets bonus for initiative
  if (playerIndex === dealerIndex) {
    return 15;
  }
  
  // Last to act gets bonus for information
  const lastPlayerIndex = (dealerIndex + numPlayers - 1) % numPlayers;
  if (playerIndex === lastPlayerIndex) {
    return 8;
  }
  
  return 0;
}

/**
 * Estimate risk of failing the contract
 */
export function calculateRisk(
  handScore: number,
  talonScore: number,
  currentBid: number,
  playerScore: number
): number {
  const expectedTotal = handScore + talonScore;
  const margin = expectedTotal - currentBid;
  
  // Risk increases if we're close to or below bid
  if (margin < 0) return 90;
  if (margin < 10) return 70;
  if (margin < 20) return 50;
  if (margin < 40) return 30;
  
  // Check if player is in dangerous score territory
  const maxScore = playerScore + 120;
  if (currentBid > maxScore) return 80;
  
  return 10;
}

/**
 * Estimate trick-taking potential
 * Rough estimate based on high cards and trump strength
 */
export function estimateTrickPotential(
  hand: Card[],
  trumpSuit: Suit | null
): number {
  let potential = 0;

  // Count high cards (A, 10, K)
  for (const card of hand) {
    if (card.rank === 'A') potential += 3;
    if (card.rank === '10') potential += 2.5;
    if (card.rank === 'K') potential += 1.5;
  }

  // Bonus for trump length
  if (trumpSuit) {
    const trumpCount = getCardsOfSuit(hand, trumpSuit).length;
    if (trumpCount >= 3) potential += trumpCount * 2;
    else if (trumpCount >= 1) potential += trumpCount;
  }

  // Bonus for marriages (control of suits)
  const marriages = evaluateMarriages(hand);
  potential += marriages.count * 2;

  // Estimate tricks: roughly 1 trick per 3-4 points of potential
  return Math.round(potential / 3);
}

/**
 * Main hand evaluation function
 * Combines all factors into a single score
 */
export function evaluateHand(
  hand: Card[],
  gameState: GameState,
  playerIndex: number
): HandEvaluation {
  const trumpSuit = gameState.trumpSuit;
  const talon = gameState.talon;
  const dealerIndex = gameState.dealerIndex;
  const numPlayers = gameState.players.length;

  // Evaluate each suit
  const suitEvaluations = new Map<Suit, SuitEvaluation>();
  let totalSuitScore = 0;

  for (const suit of SUITS) {
    const isTrump = suit === trumpSuit;
    const evalResult = evaluateSuit(hand, suit, isTrump);
    suitEvaluations.set(suit, evalResult);
    totalSuitScore += evalResult.score;
  }

  // Evaluate marriages
  const marriageEval = evaluateMarriages(hand);

  // Position bonus
  const positionBonus = calculatePositionBonus(playerIndex, dealerIndex, numPlayers);

  // Talon expectation
  const talonExpected = calculateTalonExpectation(talon, hand);

  // Risk assessment
  const player = gameState.players[playerIndex];
  const handScore = totalSuitScore + marriageEval.score;
  const risk = calculateRisk(handScore, talonExpected, gameState.bid, player?.score || 0);

  // Trick potential
  const trickTakingPotential = estimateTrickPotential(hand, trumpSuit);

  // Total score
  const totalScore = totalSuitScore + marriageEval.score + positionBonus + talonExpected;

  return {
    totalScore,
    suitEvaluations,
    marriageScore: marriageEval.score,
    marriageCount: marriageEval.count,
    positionBonus,
    talonExpected,
    risk,
    trickTakingPotential
  };
}

/**
 * Get card "usefulness" score for discard decisions
 * Higher = more useful to keep
 * Lower = better to give away
 */
export function getCardUsefulness(card: Card, suitEval: SuitEvaluation, isTrump: boolean): number {
  let usefulness = 0;

  // Base value by rank
  switch (card.rank) {
    case 'A': usefulness += 100; break;
    case '10': usefulness += 90; break;
    case 'K': usefulness += 80; break;
    case 'Q': usefulness += 70; break;
    case 'J': usefulness += 30; break;
    case '9': usefulness += 10; break;
  }

  // Bonus for being in long suit
  if (suitEval.length >= 4) usefulness += 25;
  if (suitEval.length >= 5) usefulness += 15;

  // Bonus for top cards in sequence
  if (suitEval.topSequence >= 3) usefulness += 20;

  // Extra bonus for trump
  if (isTrump) usefulness *= 1.4;

  // Penalty for lone cards (no suit length)
  if (suitEval.length === 1) usefulness -= 30;

  return usefulness;
}

/**
 * Analyze hand for optimal discard
 * Returns cards sorted by usefulness (lowest first = give away first)
 */
export function getCardsToDiscard(
  hand: Card[],
  trumpSuit: Suit | null
): Card[] {
  const scoredCards: { card: Card; usefulness: number }[] = [];

  for (const card of hand) {
    const isTrump = card.suit === trumpSuit;
    const suitEval = evaluateSuit(hand, card.suit, isTrump);
    const usefulness = getCardUsefulness(card, suitEval, isTrump);
    scoredCards.push({ card, usefulness });
  }

  // Sort by usefulness ascending (give away least useful first)
  scoredCards.sort((a, b) => a.usefulness - b.usefulness);

  return scoredCards.map(sc => sc.card);
}

/**
 * Calculate optimal bid based on hand evaluation
 * Returns recommended bid amount
 */
export function calculateOptimalBid(
  evaluation: HandEvaluation,
  playerScore: number,
  maxBid: number = 200
): number {
  const { totalScore, risk, talonExpected } = evaluation;

  // Adjust for risk
  const riskMultiplier = 1 - (risk / 200);
  const adjustedScore = Math.round(totalScore * riskMultiplier);

  // Add talon expectation
  const expectedTotal = adjustedScore + talonExpected;

  // Convert to bid (divide by ~1.8 for safety margin)
  let recommendedBid = Math.round(expectedTotal / 1.8);

  // Clamp to valid range
  recommendedBid = Math.max(100, Math.min(maxBid, recommendedBid));

  // Round to nearest 5 or 10 depending on game rules
  recommendedBid = Math.round(recommendedBid / 5) * 5;

  return recommendedBid;
}