// ============================================
// BotBrain - AI Brain for Thousand card game
// Advanced strategy with card counting
// ============================================

import { Card, Suit, Rank, PlayerState, GameState, CardInTrick, MARRIAGE_POINTS } from './types.js';
import { hasSuit, getCardsOfSuit, hasMarriage, sortHand } from './deck.js';
import { getValidCards, determineTrickWinner, getCardStrength } from './trick.js';

// Card values for scoring
const CARD_VALUES: Record<Rank, number> = {
  '9': 0,
  'J': 0,
  'Q': 0,
  'K': 0,
  '10': 10,
  'A': 11
};

// Card strength for comparison
const RANK_STRENGTH: Record<Rank, number> = {
  '9': 0,
  'J': 1,
  'Q': 2,
  'K': 3,
  '10': 4,
  'A': 5
};

/**
 * BotBrain - main AI controller for the bot
 */
export class BotBrain {
  private gameState: GameState;
  private botId: string;
  
  // Card tracking
  private remainingCards: Map<Suit, Set<Rank>> = new Map();
  private playedCards: Card[] = [];
  
  constructor(gameState: GameState, botId: string) {
    this.gameState = gameState;
    this.botId = botId;
    this.initializeCardTracker();
  }
  
  /**
   * Initialize card tracking - count all cards that could be in play
   */
  private initializeCardTracker(): void {
    const ranks: Rank[] = ['9', 'J', 'Q', 'K', '10', 'A'];
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const suit of suits) {
      this.remainingCards.set(suit, new Set(ranks));
    }
    
    // Mark cards that are known to be in bot's hand
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (bot) {
      for (const card of bot.hand) {
        this.remainingCards.get(card.suit)?.delete(card.rank);
      }
    }
    
    // Mark cards in talon
    for (const card of this.gameState.talon) {
      this.remainingCards.get(card.suit)?.delete(card.rank);
    }
    
    // Mark cards already played in previous tricks
    for (const trick of this.gameState.tricks) {
      for (const cardInTrick of trick.cards) {
        this.markCardPlayed(cardInTrick.card);
      }
    }
  }
  
  /**
   * Mark a card as played
   */
  private markCardPlayed(card: Card): void {
    this.playedCards.push(card);
    this.remainingCards.get(card.suit)?.delete(card.rank);
  }
  
  /**
   * Get remaining cards count in a suit
   */
  public getRemainingCount(suit: Suit): number {
    return this.remainingCards.get(suit)?.size || 0;
  }
  
  /**
   * Check if a rank is still remaining in a suit
   */
  public isRankRemaining(suit: Suit, rank: Rank): boolean {
    return this.remainingCards.get(suit)?.has(rank) || false;
  }
  
  /**
   * Evaluate hand strength
   * Returns a score representing hand power
   */
  public evaluateHand(hand: Card[]): number {
    let score = 0;
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const card of hand) {
      score += CARD_VALUES[card.rank];
    }
    
    // Add marriage bonuses
    for (const suit of suits) {
      if (hasMarriage(hand, suit)) {
        score += MARRIAGE_POINTS[suit];
      }
    }
    
    // Add bonus for having top cards (A, 10, K, Q) in same suit
    for (const suit of suits) {
      const suitCards = getCardsOfSuit(hand, suit);
      const hasAce = suitCards.some(c => c.rank === 'A');
      const hasTen = suitCards.some(c => c.rank === '10');
      const hasKing = suitCards.some(c => c.rank === 'K');
      const hasQueen = suitCards.some(c => c.rank === 'Q');
      
      // Control bonus: having top cards in a suit
      let controls = 0;
      if (hasAce) controls++;
      if (hasTen) controls++;
      if (hasKing) controls++;
      if (hasQueen) controls++;
      
      if (controls >= 2) {
        score += controls * 5; // Bonus for control
      }
    }
    
    return score;
  }
  
  /**
   * Calculate expected score from talon
   */
  public calculateTalonExpectation(talon: Card[]): number {
    if (talon.length === 0) return 0;
    
    let points = 0;
    for (const card of talon) {
      points += CARD_VALUES[card.rank];
    }
    
    // Add potential marriage if K+Q in talon
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    for (const suit of suits) {
      const talonSuitCards = getCardsOfSuit(talon, suit);
      const hasKing = talonSuitCards.some(c => c.rank === 'K');
      const hasQueen = talonSuitCards.some(c => c.rank === 'Q');
      if (hasKing && hasQueen) {
        points += MARRIAGE_POINTS[suit];
      }
    }
    
    return points;
  }
  
  /**
   * Decide on bidding
   */
  public decideBid(): { action: 'bid' | 'pass'; amount?: number } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { action: 'pass' };
    
    const currentBid = this.gameState.bid;
    const handStrength = this.evaluateHand(bot.hand);
    const talonExpectation = this.calculateTalonExpectation(this.gameState.talon);
    
    // If no one has bid yet
    if (currentBid === 0) {
      // Open with 100 if hand is decent
      if (handStrength >= 30) {
        return { action: 'bid', amount: 100 };
      }
      return { action: 'pass' };
    }
    
    // Calculate expected total
    const expectedScore = handStrength + talonExpectation;
    const bidToBeat = currentBid + this.gameState.rules.biddingStep;
    
    // Risk assessment - don't overbid
    const maxSafeBid = Math.min(200, bot.score + 120);
    
    if (expectedScore >= bidToBeat && bidToBeat <= maxSafeBid) {
      // Good hand - bid higher
      const proposedBid = Math.max(100, currentBid + this.gameState.rules.biddingStep);
      return { action: 'bid', amount: Math.min(proposedBid, 200) };
    }
    
    // Pass if bid is too high or random chance
    if (currentBid >= maxSafeBid || Math.random() < 0.35) {
      return { action: 'pass' };
    }
    
    // Counter-bid if reasonable
    return { action: 'bid', amount: Math.min(bidToBeat, maxSafeBid) };
  }
  
  /**
   * Decide which cards to give to opponents
   */
  public decideGiveCards(): { cards: Card[]; targetPlayerIds: string[] } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { cards: [], targetPlayerIds: [] };
    
    // Sort cards by "uselessness" - lowest value first, avoid giving control cards
    const sortedHand = [...bot.hand].sort((a, b) => {
      const valueA = this.getCardUselessness(a);
      const valueB = this.getCardUselessness(b);
      return valueA - valueB;
    });
    
    // Give first 2 cards (one to each opponent)
    const cardsToGive = sortedHand.slice(0, 2);
    
    const targetPlayerIds = this.gameState.players
      .filter(p => p.id !== this.botId)
      .map(p => p.id);
    
    return { cards: cardsToGive, targetPlayerIds };
  }
  
  /**
   * How "useless" a card is (higher = more useless to keep)
   */
  private getCardUselessness(card: Card): number {
    // Keep high cards (A, 10, K, Q) - low uselessness
    if (card.rank === 'A') return 100;
    if (card.rank === '10') return 90;
    if (card.rank === 'K') return 80;
    if (card.rank === 'Q') return 70;
    
    // Discard 9s and Jacks - high uselessness
    if (card.rank === '9') return 10;
    if (card.rank === 'J') return 20;
    
    return 50;
  }
  
  /**
   * Decide final bid after seeing talon
   */
  public decideFinalBid(): number {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return this.gameState.bid;
    
    const handStrength = this.evaluateHand(bot.hand);
    const currentBid = this.gameState.bid;
    
    // Add small increment to final bid if hand is strong
    if (handStrength >= currentBid + 20) {
      return Math.min(currentBid + 10, 200);
    }
    
    return currentBid;
  }
  
  /**
   * Main decision making for playing a card
   */
  public decidePlayCard(): Card | null {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return null;
    
    const validCards = getValidCards(bot.hand, this.gameState.currentTrick, this.gameState.trumpSuit);
    if (validCards.length === 0) return null;
    
    const isFirstInTrick = this.gameState.currentTrick.length === 0;
    const currentTrick = this.gameState.currentTrick;
    
    // Update card tracking with current trick cards
    for (const cardInTrick of currentTrick) {
      this.markCardPlayed(cardInTrick.card);
    }
    
    // Strategy 1: First move - play Ace if we have it
    if (isFirstInTrick) {
      const ace = validCards.find(c => c.rank === 'A');
      if (ace) {
        return ace;
      }
    }
    
    // Strategy 2: If someone else led, analyze the lead
    if (!isFirstInTrick && currentTrick.length > 0) {
      const leadCard = currentTrick[0].card;
      const leadSuit = leadCard.suit;
      const leadStrength = RANK_STRENGTH[leadCard.rank];
      
      // Check if we can beat the lead card
      const suitCards = getCardsOfSuit(validCards, leadSuit);
      
      if (suitCards.length > 0) {
        // We have the suit - should we beat?
        
        // Find highest card we can play in this suit
        const highestInSuit = suitCards.sort((a, b) => 
          RANK_STRENGTH[b.rank] - RANK_STRENGTH[a.rank]
        )[0];
        
        // Calculate trick value
        const trickValue = this.calculateTrickValue(currentTrick);
        
        // If lead is high card and trick is valuable, try to beat
        if (leadStrength >= 4 && trickValue >= 20) {
          if (RANK_STRENGTH[highestInSuit.rank] > leadStrength) {
            return highestInSuit; // Beat them!
          }
        }
        
        // If lead is Ace/10, try to beat if possible
        if ((leadCard.rank === 'A' || leadCard.rank === '10') && 
            RANK_STRENGTH[highestInSuit.rank] > leadStrength) {
          return highestInSuit;
        }
        
        // Otherwise, play lowest in suit to "discard"
        return suitCards.sort((a, b) => 
          RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]
        )[0];
      }
      
      // We don't have the suit - decide on trump or dump
      if (this.gameState.trumpSuit) {
        const trumpCards = getCardsOfSuit(validCards, this.gameState.trumpSuit);
        
        if (trumpCards.length > 0) {
          // Trump dump strategy - only use if trick is very valuable
          const currentTrickValue = this.calculateTrickValue(currentTrick);
          if (currentTrickValue >= 30) {
            const lowestTrump = trumpCards.sort((a, b) => 
              RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]
            )[0];
            return lowestTrump;
          }
        }
      }
      
      // Dump lowest card
      return validCards.sort((a, b) => 
        RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]
      )[0];
    }
    
    // Default: play lowest valid card
    return validCards.sort((a, b) => 
      RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]
    )[0];
  }
  
  /**
   * Calculate current trick value
   */
  private calculateTrickValue(cards: CardInTrick[]): number {
    return cards.reduce((sum, c) => sum + CARD_VALUES[c.card.rank], 0);
  }
  
  /**
   * Check if we should declare marriage
   */
  public shouldDeclareMarriage(): { should: boolean; suit?: Suit } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { should: false };
    
    // Need to have won at least one trick
    if (bot.tricksWon === 0) return { should: false };
    
    // Check if in trick playing phase and it's our turn
    if (this.gameState.currentPlayerIndex !== 
        this.gameState.players.findIndex(p => p.id === this.botId)) {
      return { should: false };
    }
    
    // Find marriages in hand
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const suit of suits) {
      if (hasMarriage(bot.hand, suit)) {
        // Check if we have control in this suit
        const suitCards = getCardsOfSuit(bot.hand, suit);
        const hasAce = suitCards.some(c => c.rank === 'A');
        const hasTen = suitCards.some(c => c.rank === '10');
        
        // Declare if we have A or 10 in the suit (control)
        if (hasAce || hasTen) {
          return { should: true, suit };
        }
      }
    }
    
    return { should: false };
  }
  
  /**
   * Get strategy description for logging
   */
  public getStrategyDescription(action: string): string {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return '';
    
    const handStrength = this.evaluateHand(bot.hand);
    
    switch (action) {
      case 'bid':
        return `Hand strength: ${handStrength}, Talon: ${this.gameState.talon.length} cards`;
      case 'play':
        const validCards = getValidCards(bot.hand, this.gameState.currentTrick, this.gameState.trumpSuit);
        return `Valid cards: ${validCards.length}, First in trick: ${this.gameState.currentTrick.length === 0}`;
      default:
        return '';
    }
  }
}

/**
 * Factory function to create BotBrain
 */
export function createBotBrain(gameState: GameState, botId: string): BotBrain {
  return new BotBrain(gameState, botId);
}