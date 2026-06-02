// ============================================
// CardTracker - Advanced card counting and analysis
// Tracks all played cards and provides strategic insights
// ============================================

import { Card, Suit, Rank, GameState, CardInTrick } from './types.js';
import { getCardsOfSuit } from './deck.js';

// Rank strength for comparison
const RANK_STRENGTH: Record<Rank, number> = {
  '9': 0,
  'J': 1,
  'Q': 2,
  'K': 3,
  '10': 4,
  'A': 5
};

/**
 * Represents cards played in a suit
 */
export interface SuitAnalysis {
  suit: Suit;
  cardsPlayed: Card[];
  cardsRemaining: Card[];
  hasAceRemaining: boolean;
  hasTenRemaining: boolean;
  hasKingRemaining: boolean;
  hasQueenRemaining: boolean;
  highestRankRemaining: Rank | null;
  controlCardsRemaining: number; // How many of A, 10, K, Q remain
}

/**
 * Complete analysis of the table
 */
export interface TableAnalysis {
  suits: Map<Suit, SuitAnalysis>;
  trumpsPlayed: Card[];
  trumpsRemaining: Card[];
  mostDangerousCards: Card[]; // Cards that could beat our best
  knownCardsByPlayer: Map<string, Card[]>;
}

/**
 * CardTracker - tracks all cards that have been played
 * and provides strategic analysis for bot decisions
 */
export class CardTracker {
  private gameState: GameState;
  private botId: string;
  
  // Track all cards ever played (lifetime)
  private allPlayedCards: Card[] = [];
  
  // Current round tracking
  private currentRoundPlayedCards: Card[] = [];
  
  // Track who played what
  private cardsPlayedByPlayer: Map<string, Card[]> = new Map();
  
  constructor(gameState: GameState, botId: string) {
    this.gameState = gameState;
    this.botId = botId;
    this.initializeFromGameState();
  }
  
  /**
   * Initialize tracking from current game state
   */
  private initializeFromGameState(): void {
    // Get all previously played cards from tricks
    for (const trick of this.gameState.tricks) {
      for (const cardEntry of trick.cards) {
        this.recordPlayedCard(cardEntry.card, cardEntry.playerId);
      }
    }
    
    // Track current trick
    for (const cardEntry of this.gameState.currentTrick) {
      this.recordPlayedCard(cardEntry.card, cardEntry.playerId);
    }
  }
  
  /**
   * Record a card as played
   */
  public recordPlayedCard(card: Card, playerId: string): void {
    this.allPlayedCards.push({ ...card });
    this.currentRoundPlayedCards.push({ ...card });
    
    // Track by player
    const playerCards = this.cardsPlayedByPlayer.get(playerId) || [];
    playerCards.push({ ...card });
    this.cardsPlayedByPlayer.set(playerId, playerCards);
  }
  
  /**
   * Reset for new round
   */
  public newRound(): void {
    this.currentRoundPlayedCards = [];
  }
  
  /**
   * Get all cards played in a specific suit
   */
  public getCardsPlayedInSuit(suit: Suit): Card[] {
    return this.allPlayedCards.filter(c => c.suit === suit);
  }
  
  /**
   * Get all cards remaining in a suit (not yet played)
   */
  public getCardsRemainingInSuit(suit: Suit): Card[] {
    const ranks: Rank[] = ['9', 'J', 'Q', 'K', '10', 'A'];
    const played = this.getCardsPlayedInSuit(suit);
    
    return ranks
      .filter(rank => !played.some(c => c.rank === rank))
      .map(rank => ({ suit, rank, value: 0 }));
  }
  
  /**
   * Get highest rank remaining in a suit
   */
  public getHighestRankRemaining(suit: Suit): Rank | null {
    const remaining = this.getCardsRemainingInSuit(suit);
    if (remaining.length === 0) return null;
    
    return remaining
      .sort((a, b) => RANK_STRENGTH[b.rank] - RANK_STRENGTH[a.rank])[0]
      .rank;
  }
  
  /**
   * Check if specific rank is still remaining
   */
  public isRankRemaining(suit: Suit, rank: Rank): boolean {
    return this.getCardsRemainingInSuit(suit).some(c => c.rank === rank);
  }
  
  /**
   * Check if we can safely play a card (no higher cards can beat us)
   * This is the KEY method for strategic decisions
   */
  public canWinTrickWith(card: Card, trumpSuit: Suit | null): boolean {
    const suit = card.suit;
    
    // If it's trump, check remaining trumps
    if (trumpSuit && suit === trumpSuit) {
      const higherTrumps = this.getCardsRemainingInSuit(trumpSuit)
        .filter(c => RANK_STRENGTH[c.rank] > RANK_STRENGTH[card.rank]);
      return higherTrumps.length === 0;
    }
    
    // Not trump - need to check:
    // 1. Are there higher cards in the same suit?
    const higherInSuit = this.getCardsRemainingInSuit(suit)
      .filter(c => RANK_STRENGTH[c.rank] > RANK_STRENGTH[card.rank]);
    
    if (higherInSuit.length > 0) return false;
    
    // 2. Could someone trump us?
    if (trumpSuit) {
      const trumpsRemaining = this.getCardsRemainingInSuit(trumpSuit);
      if (trumpsRemaining.length > 0) {
        // If we don't have trump and others might have trump, we're vulnerable
        const bot = this.gameState.players.find(p => p.id === this.botId);
        const botHasTrump = bot?.hand.some(c => c.suit === trumpSuit);
        if (!botHasTrump) return false;
      }
    }
    
    return true;
  }
  
  /**
   * Get detailed analysis of a suit
   */
  public analyzeSuit(suit: Suit): SuitAnalysis {
    const cardsPlayed = this.getCardsPlayedInSuit(suit);
    const cardsRemaining = this.getCardsRemainingInSuit(suit);
    
    return {
      suit,
      cardsPlayed,
      cardsRemaining,
      hasAceRemaining: cardsRemaining.some(c => c.rank === 'A'),
      hasTenRemaining: cardsRemaining.some(c => c.rank === '10'),
      hasKingRemaining: cardsRemaining.some(c => c.rank === 'K'),
      hasQueenRemaining: cardsRemaining.some(c => c.rank === 'Q'),
      highestRankRemaining: this.getHighestRankRemaining(suit),
      controlCardsRemaining: cardsRemaining.filter(c => 
        c.rank === 'A' || c.rank === '10' || c.rank === 'K' || c.rank === 'Q'
      ).length
    };
  }
  
  /**
   * Get complete table analysis
   */
  public getTableAnalysis(): TableAnalysis {
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const suitAnalysisMap = new Map<Suit, SuitAnalysis>();
    
    for (const suit of suits) {
      suitAnalysisMap.set(suit, this.analyzeSuit(suit));
    }
    
    const trumpSuit = this.gameState.trumpSuit;
    const trumpsPlayed = trumpSuit ? this.getCardsPlayedInSuit(trumpSuit) : [];
    const trumpsRemaining = trumpSuit ? this.getCardsRemainingInSuit(trumpSuit) : [];
    
    return {
      suits: suitAnalysisMap,
      trumpsPlayed,
      trumpsRemaining,
      mostDangerousCards: this.getMostDangerousCards(),
      knownCardsByPlayer: this.cardsPlayedByPlayer
    };
  }
  
  /**
   * Get most dangerous cards (highest that could still be played)
   */
  private getMostDangerousCards(): Card[] {
    const dangerous: Card[] = [];
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const suit of suits) {
      const highest = this.getHighestRankRemaining(suit);
      if (highest) {
        dangerous.push({ suit, rank: highest, value: 0 });
      }
    }
    
    return dangerous;
  }
  
  /**
   * Check if suit is "exhausted" (all cards played)
   */
  public isSuitExhausted(suit: Suit): boolean {
    return this.getCardsRemainingInSuit(suit).length === 0;
  }
  
  /**
   * Get count of cards remaining in suit
   */
  public getRemainingCount(suit: Suit): number {
    return this.getCardsRemainingInSuit(suit).length;
  }
  
  /**
   * Should we play conservatively?
   * Returns true if many high cards have been played (safer)
   */
  public shouldPlayConservatively(suit: Suit): boolean {
    const analysis = this.analyzeSuit(suit);
    // If few high cards remain, it's safer
    return analysis.controlCardsRemaining <= 2;
  }
  
  /**
   * Get string representation for logging
   */
  public getLogString(): string {
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const lines: string[] = ['[Card Tracker]'];
    
    for (const suit of suits) {
      const analysis = this.analyzeSuit(suit);
      const played = analysis.cardsPlayed.map(c => c.rank).join(',') || 'none';
      const remaining = analysis.cardsRemaining.map(c => c.rank).join(',') || 'none';
      lines.push(`  ${suit}: played(${played}) remaining(${remaining})`);
    }
    
    return lines.join('\n');
  }
  
  /**
   * Simple estimate: can we win this trick?
   * More conservative than canWinTrickWith
   */
  public willWinTrick(card: Card, currentTrick: CardInTrick[], trumpSuit: Suit | null): boolean {
    // If we're leading, we win our own trick
    if (currentTrick.length === 0) return true;
    
    const leadSuit = currentTrick[0].card.suit;
    
    // If we play trump and there are no higher trumps remaining, we win
    if (trumpSuit && card.suit === trumpSuit) {
      const higherTrumps = this.getCardsRemainingInSuit(trumpSuit)
        .filter(c => RANK_STRENGTH[c.rank] > RANK_STRENGTH[card.rank]);
      if (higherTrumps.length === 0) return true;
    }
    
    // If we follow suit and no higher cards remain in that suit, we win
    if (card.suit === leadSuit) {
      const higherInSuit = this.getCardsRemainingInSuit(leadSuit)
        .filter(c => RANK_STRENGTH[c.rank] > RANK_STRENGTH[card.rank]);
      return higherInSuit.length === 0;
    }
    
    // We don't follow suit - we lose (unless we trump)
    return false;
  }
}

/**
 * Factory function
 */
export function createCardTracker(gameState: GameState, botId: string): CardTracker {
  return new CardTracker(gameState, botId);
}