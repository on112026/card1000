// ============================================
// TrickSimulator - Monte Carlo simulation for trick decisions
// Improves bot decisions by simulating possible outcomes
// ============================================

import { Card, Suit, Rank, GameState, CardInTrick } from './types.js';
import { getValidCards, determineTrickWinner } from './trick.js';
import { getCardsOfSuit, createShuffledDeck } from './deck.js';

// Default simulation count
const DEFAULT_SIMULATIONS = 150;

/**
 * Simulation result for a single card
 */
export interface CardSimulationResult {
  card: Card;
  averageScore: number;
  winRate: number;           // Probability of winning the trick
  estimatedPoints: number;   // Expected points from the trick
  confidence: number;        // How confident we are in this estimate (0-100)
}

/**
 * Simulated game state for Monte Carlo
 */
interface SimulatedState {
  hand: Card[];              // Bot's remaining hand
  otherHands: Map<string, Card[]>;  // Other players' hands
  currentTrick: CardInTrick[];
  trumpSuit: Suit | null;
  tricksPlayed: number;
}

/**
 * Monte Carlo simulator for trick decisions
 */
export class TrickSimulator {
  private gameState: GameState;
  private botId: string;
  private simulations: number;

  constructor(gameState: GameState, botId: string, simulations: number = DEFAULT_SIMULATIONS) {
    this.gameState = gameState;
    this.botId = botId;
    this.simulations = simulations;
  }

  /**
   * Evaluate all valid cards using Monte Carlo simulation
   * Returns cards ranked by expected value
   */
  public simulateCardChoices(validCards: Card[]): CardSimulationResult[] {
    if (validCards.length === 1) {
      return [{
        card: validCards[0],
        averageScore: 100,
        winRate: 0.5,
        estimatedPoints: this.estimateTrickPoints(validCards[0]),
        confidence: 100
      }];
    }

    const results: CardSimulationResult[] = [];

    for (const card of validCards) {
      const result = this.simulateSingleCard(card, validCards);
      results.push(result);
    }

    // Sort by average score descending
    results.sort((a, b) => b.averageScore - a.averageScore);

    return results;
  }

  /**
   * Simulate playing a single card multiple times
   */
  private simulateSingleCard(card: Card, validCards: Card[]): CardSimulationResult {
    let totalScore = 0;
    let wins = 0;
    let totalPoints = 0;

    for (let i = 0; i < this.simulations; i++) {
      const simulationResult = this.runSingleSimulation(card);
      totalScore += simulationResult.score;
      wins += simulationResult.won ? 1 : 0;
      totalPoints += simulationResult.points;
    }

    return {
      card,
      averageScore: totalScore / this.simulations,
      winRate: wins / this.simulations,
      estimatedPoints: totalPoints / this.simulations,
      confidence: Math.min(100, Math.round(this.simulations / 2))
    };
  }

  /**
   * Run a single Monte Carlo simulation
   * Simulates random plays by opponents
   */
  private runSingleSimulation(botCard: Card): { score: number; won: boolean; points: number } {
    // Create simulated hands for all players
    const simulatedState = this.createSimulatedState(botCard);

    // Simulate the rest of the trick with random opponent moves
    const trickResult = this.simulateTrickCompletion(simulatedState, botCard);

    // Calculate score based on outcome
    let score = trickResult.points;

    // Big bonus for winning the trick
    if (trickResult.won) {
      score += 50;
    } else {
      // Penalty for losing important cards (A, 10) when not winning
      if (botCard.rank === 'A' || botCard.rank === '10') {
        score -= 20;
      }
    }

    // Bonus for creating marriage opportunity
    if (this.willAllowMarriage(botCard)) {
      score += 30;
    }

    return {
      score,
      won: trickResult.won,
      points: trickResult.points
    };
  }

  /**
   * Create simulated state with random opponent hands
   */
  private createSimulatedState(botCard: Card): SimulatedState {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) {
      throw new Error('Bot not found');
    }

    // Bot's hand without the card being played
    const botHand = bot.hand.filter(c => c.suit !== botCard.suit || c.rank !== botCard.rank);

    // Simulate other players' hands (random distribution)
    const otherHands = new Map<string, Card[]>();
    const otherPlayers = this.gameState.players.filter(p => p.id !== this.botId);

    // Simple simulation: assign random cards from remaining deck
    const remainingDeck = this.getRemainingCards();

    for (const player of otherPlayers) {
      const handSize = Math.min(7, remainingDeck.length / otherPlayers.length);
      const hand: Card[] = [];

      for (let i = 0; i < handSize && remainingDeck.length > 0; i++) {
        const randomIndex = Math.floor(Math.random() * remainingDeck.length);
        hand.push(remainingDeck.splice(randomIndex, 1)[0]);
      }

      otherHands.set(player.id, hand);
    }

    return {
      hand: botHand,
      otherHands,
      currentTrick: [
        ...this.gameState.currentTrick,
        { card: botCard, playerId: this.botId }
      ],
      trumpSuit: this.gameState.trumpSuit,
      tricksPlayed: this.gameState.tricks.length
    };
  }

  /**
   * Get cards that are not in bot's hand or talon or already played
   */
  private getRemainingCards(): Card[] {
    const knownCards: Card[] = [];
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks: Rank[] = ['9', 'J', 'Q', 'K', '10', 'A'];

    // Add all cards
    for (const suit of suits) {
      for (const rank of ranks) {
        knownCards.push({ suit, rank, value: 0 });
      }
    }

    // Remove bot's hand cards
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (bot) {
      for (const card of bot.hand) {
        const index = knownCards.findIndex(
          c => c.suit === card.suit && c.rank === card.rank
        );
        if (index >= 0) knownCards.splice(index, 1);
      }
    }

    // Remove talon cards
    for (const card of this.gameState.talon) {
      const index = knownCards.findIndex(
        c => c.suit === card.suit && c.rank === card.rank
      );
      if (index >= 0) knownCards.splice(index, 1);
    }

    // Remove already played cards
    for (const trick of this.gameState.tricks) {
      for (const cardInTrick of trick.cards) {
        const index = knownCards.findIndex(
          c => c.suit === cardInTrick.card.suit && c.rank === cardInTrick.card.rank
        );
        if (index >= 0) knownCards.splice(index, 1);
      }
    }

    return knownCards;
  }

  /**
   * Simulate opponents playing their cards
   */
  private simulateTrickCompletion(
    state: SimulatedState,
    botCard: Card
  ): { won: boolean; points: number } {
    const leadCard = state.currentTrick[0].card;
    const leadSuit = leadCard.suit;

    let currentWinner = determineTrickWinner(
      state.currentTrick,
      state.trumpSuit,
      leadSuit
    );

    // Simulate opponents playing
    const otherPlayers = this.gameState.players.filter(p => p.id !== this.botId);
    let trickPoints = this.calculateTrickPoints(state.currentTrick);

    for (const player of otherPlayers) {
      const hand = state.otherHands.get(player.id);
      if (!hand || hand.length === 0) continue;

      // Get valid cards for this player
      const validCards = getValidCards(hand, state.currentTrick, state.trumpSuit);

      // Simple AI: play highest valid card with some randomness
      const cardToPlay = this.chooseSimulatedCard(validCards, leadSuit, state.trumpSuit);

      state.currentTrick.push({ card: cardToPlay, playerId: player.id });

      // Remove from hand
      const cardIndex = hand.findIndex(
        c => c.suit === cardToPlay.suit && c.rank === cardToPlay.rank
      );
      if (cardIndex >= 0) hand.splice(cardIndex, 1);

      // Update winner
      currentWinner = determineTrickWinner(
        state.currentTrick,
        state.trumpSuit,
        leadSuit
      );

      trickPoints = this.calculateTrickPoints(state.currentTrick);
    }

    return {
      won: currentWinner === this.botId,
      points: trickPoints
    };
  }

  /**
   * Choose a card for simulated opponent (simple AI)
   */
  private chooseSimulatedCard(
    validCards: Card[],
    leadSuit: Suit,
    trumpSuit: Suit | null
  ): Card {
    if (validCards.length === 0) {
      throw new Error('No valid cards for simulation');
    }

    // Simple strategy: try to win if possible
    const leadSuitCards = getCardsOfSuit(validCards, leadSuit);
    const trumpCards = trumpSuit ? getCardsOfSuit(validCards, trumpSuit) : [];

    // If leading with trump and can win, play highest trump
    if (trumpSuit && leadSuit === trumpSuit && trumpCards.length > 0) {
      return this.getHighestCard(trumpCards);
    }

    // Otherwise play random card (varied strategy)
    const randomIndex = Math.floor(Math.random() * validCards.length);
    return validCards[randomIndex];
  }

  /**
   * Get highest card from a set
   */
  private getHighestCard(cards: Card[]): Card {
    const RANK_STRENGTH: Record<Rank, number> = {
      '9': 0, 'J': 1, 'Q': 2, 'K': 3, '10': 4, 'A': 5
    };
    return [...cards].sort((a, b) => RANK_STRENGTH[b.rank] - RANK_STRENGTH[a.rank])[0];
  }

  /**
   * Calculate points in a trick
   */
  private calculateTrickPoints(cards: CardInTrick[]): number {
    const CARD_POINTS: Record<Rank, number> = {
      '9': 0, 'J': 2, 'Q': 3, 'K': 4, '10': 10, 'A': 11
    };
    return cards.reduce((sum, entry) => sum + CARD_POINTS[entry.card.rank], 0);
  }

  /**
   * Estimate trick points for a card
   */
  private estimateTrickPoints(card: Card): number {
    return this.getCardPoints(card);
  }

  /**
   * Get card points
   */
  private getCardPoints(card: Card): number {
    switch (card.rank) {
      case 'A': return 11;
      case '10': return 10;
      case 'K': return 4;
      case 'Q': return 3;
      case 'J': return 2;
      default: return 0;
    }
  }

  /**
   * Check if playing this card allows marriage declaration
   */
  private willAllowMarriage(card: Card): boolean {
    if (card.rank !== 'Q' && card.rank !== 'K') return false;

    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return false;

    const suit = card.suit;
    const suitCards = getCardsOfSuit(bot.hand, suit);

    // If we play Q and have K, or play K and have Q
    if (card.rank === 'Q') {
      return suitCards.some(c => c.rank === 'K');
    } else {
      return suitCards.some(c => c.rank === 'Q');
    }
  }

  /**
   * Get the best card to play based on simulation
   * This is the main entry point for the trick playing logic
   */
  public getBestCard(validCards: Card[]): Card {
    const results = this.simulateCardChoices(validCards);

    if (results.length === 0) {
      throw new Error('No valid cards');
    }

    console.log(`[Trick Simulator] Simulated ${this.simulations} times:`);
    for (const result of results) {
      console.log(`  ${result.card.rank}${result.card.suit}: score=${Math.round(result.averageScore)}, ` +
        `winRate=${Math.round(result.winRate * 100)}%, points=${result.estimatedPoints}`);
    }

    return results[0].card;
  }
}

/**
 * Factory function to create TrickSimulator
 */
export function createTrickSimulator(
  gameState: GameState,
  botId: string,
  simulations?: number
): TrickSimulator {
  return new TrickSimulator(gameState, botId, simulations);
}

/**
 * Simple greedy evaluation (faster, less accurate)
 * Use when Monte Carlo would be too slow
 * 
 * FIXED: Now correctly handles the case when bot is leading (first in trick)
 */
export function greedyEvaluateCard(
  card: Card,
  gameState: GameState,
  botId: string
): number {
  let score = 0;

  const CARD_POINTS: Record<Rank, number> = {
    '9': 0, 'J': 2, 'Q': 3, 'K': 4, '10': 10, 'A': 11
  };

  // Base points
  score += CARD_POINTS[card.rank];

  // Simulate if we would win
  const simulatedTrick: CardInTrick[] = [
    ...gameState.currentTrick,
    { card, playerId: botId }
  ];

  if (simulatedTrick.length > 1) {
    // There are already cards in the trick - determine if we can win
    const leadSuit = simulatedTrick[0].card.suit;
    const winner = determineTrickWinner(simulatedTrick, gameState.trumpSuit, leadSuit);

    if (winner === botId) {
      score += 50; // Big bonus for winning
    } else {
      // Penalty for playing high cards (A, 10) when we can't win
      if (card.rank === 'A' || card.rank === '10') {
        score -= 15;
      }
    }
  } else if (simulatedTrick.length === 1) {
    // Bot is leading - we control the lead suit
    // This is GOOD - we can choose what to lead
    score += 20;
    
    // Bonus for leading with Ace (control) or 10
    if (card.rank === 'A' || card.rank === '10') {
      score += 10;
    }
  }

  // Trump bonus (trumps are powerful)
  if (gameState.trumpSuit && card.suit === gameState.trumpSuit) {
    score *= 1.3;
  }

  // Penalty for throwing Ace when we don't have the suit controlled
  // (this happens when we don't have the lead suit)
  if (card.rank === 'A' && gameState.currentTrick.length > 0) {
    const leadSuit = gameState.currentTrick[0].card.suit;
    if (leadSuit !== card.suit && card.suit !== gameState.trumpSuit) {
      // We're throwing Ace in non-trump suit - risky!
      score -= 10;
    }
  }

  return score;
}
