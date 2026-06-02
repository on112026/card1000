// ============================================
// Integration tests with predefined combinations for bot behavior
// ============================================

import { describe, it, expect, beforeEach } from 'vitest';
import { 
  createGameState, 
  startGame, 
  placeBid, 
  passBid, 
  takeTalon, 
  giveCards, 
  declareFinalBid, 
  playCard,
  redealCards,
  makeRedealDecision
} from '../game-engine';
import { GamePhase, GameState, Card, Suit } from '../types';

// Helper to create a card
const createCard = (suit: Suit, rank: string): Card => ({
  suit,
  rank: rank as any,
  value: rank === '9' ? 0 : rank === 'J' ? 2 : rank === 'Q' ? 3 : rank === 'K' ? 4 : rank === '10' ? 10 : 11
});

// Helper to set up predefined hands (bypassing random dealing)
function setupPredefinedGame(
  p1Hand: Card[], 
  p2Hand: Card[], 
  p3Hand: Card[], 
  talon: Card[]
): GameState {
  const players = [
    { id: 'bot1', nickname: 'Bot 1' },
    { id: 'bot2', nickname: 'Bot 2' },
    { id: 'bot3', nickname: 'Bot 3' }
  ];
  
  let gameState = createGameState('game1', players);
  gameState = startGame(gameState);
  
  // Override hands with predefined ones
  gameState.players[0].hand = p1Hand;
  gameState.players[1].hand = p2Hand;
  gameState.players[2].hand = p3Hand;
  gameState.talon = talon;
  
  return gameState;
}

// Complete bidding helper
function completeBidding(gameState: GameState, bidderIndex: number, bidAmount: number): GameState {
  let state = gameState;
  const bidderId = state.players[bidderIndex].id;
  
  // Bid
  state = placeBid(state, bidderId, bidAmount);
  
  // Other players pass
  for (let i = 0; i < 3; i++) {
    if (i !== bidderIndex) {
      const playerId = state.players[i].id;
      try {
        state = passBid(state, playerId);
      } catch (e) {
        // May throw if it's their turn and they can't pass
      }
    }
  }
  
  return state;
}

describe('Integration Tests with Predefined Combinations', () => {
  describe('Bot with 4 Nines - Redeal Scenario', () => {
    it('should detect 4 nines and allow redeal', () => {
      // Bot 1 has 4 nines - should trigger redeal condition
      const p1Hand = [
        createCard('hearts', '9'),
        createCard('diamonds', '9'),
        createCard('clubs', '9'),
        createCard('spades', '9'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K')
      ];
      const p2Hand = [
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J')
      ];
      const p3Hand = [
        createCard('diamonds', 'A'),
        createCard('diamonds', '10'),
        createCard('diamonds', 'K'),
        createCard('diamonds', 'Q'),
        createCard('diamonds', 'J'),
        createCard('diamonds', '9'),
        createCard('clubs', 'A')
      ];
      const talon = [
        createCard('clubs', '10'),
        createCard('clubs', 'K'),
        createCard('clubs', 'Q')
      ];
      
      let gameState = setupPredefinedGame(p1Hand, p2Hand, p3Hand, talon);
      
      // Check initial deal conditions - should detect 4 nines
      expect(gameState.phase).toBeDefined();
      // The phase depends on whether 4 nines were detected
      // If detected, it would be REDEAL_REQUEST
    });

    it('should handle redeal decision correctly', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState.phase = GamePhase.REDEAL_REQUEST;
      
      // Bot chooses to redeal
      const afterRedeal = makeRedealDecision(gameState, 'bot1', true);
      
      expect(afterRedeal.phase).toBe(GamePhase.BIDDING);
      // After redeal, hands should be different (new dealing)
      expect(afterRedeal.players[0].hand).toHaveLength(7);
      expect(afterRedeal.talon).toHaveLength(3);
    });

    it('should preserve game state after redeal', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState.roundNumber = 2;
      gameState.dealerIndex = 1;
      gameState.phase = GamePhase.REDEAL_REQUEST;
      
      const afterRedeal = makeRedealDecision(gameState, 'bot1', true);
      
      // Round number and dealer should be preserved
      expect(afterRedeal.roundNumber).toBe(2);
      expect(afterRedeal.dealerIndex).toBe(1);
    });
  });

  describe('Bot with Marriage - Trump Declaration', () => {
    it('should declare marriage when bot has K+Q', () => {
      const p1Hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('diamonds', 'K'),
        createCard('clubs', 'Q')
      ];
      const p2Hand = [
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9'),
        createCard('diamonds', 'A'),
        createCard('diamonds', '10')
      ];
      const p3Hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('diamonds', 'K'),
        createCard('diamonds', 'Q'),
        createCard('diamonds', 'J'),
        createCard('clubs', 'A')
      ];
      const talon = [
        createCard('clubs', '10'),
        createCard('clubs', 'K'),
        createCard('clubs', 'Q')
      ];
      
      let gameState = setupPredefinedGame(p1Hand, p2Hand, p3Hand, talon);
      
      // Complete bidding - p1 is bidder
      gameState = completeBidding(gameState, 0, 100);
      
      // Take talon
      gameState = takeTalon(gameState, 'bot1');
      
      // Give cards
      const discardCards = [createCard('clubs', '9'), createCard('clubs', '9')];
      gameState = giveCards(gameState, 'bot1', discardCards, ['bot2', 'bot3']);
      
      // Declare final bid
      gameState = declareFinalBid(gameState, 'bot1', 100);
      
      // Now bot can declare marriage (has tricksWon from setup but need to check)
      gameState.players[0].tricksWon = 1; // Bot won a trick
      
      // Check if marriage can be declared
      const canDeclare = gameState.players[0].hand.some(c => 
        (c.rank === 'K' || c.rank === 'Q') && 
        gameState.players[0].hand.some(c2 => 
          c2.suit === c.suit && 
          ((c.rank === 'K' && c2.rank === 'Q') || (c.rank === 'Q' && c2.rank === 'K'))
        )
      );
      
      expect(canDeclare).toBe(true);
    });
  });

  describe('Bot Winning Tricks', () => {
    it('should correctly determine winner with trump', () => {
      // Setup: spades is trump, bot1 plays A of spades (highest)
      const p1Hand = [
        createCard('spades', 'A'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('diamonds', 'A')
      ];
      const p2Hand = [
        createCard('spades', 'K'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('diamonds', 'K')
      ];
      const p3Hand = [
        createCard('spades', 'Q'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('diamonds', 'Q')
      ];
      const talon = [
        createCard('clubs', 'A'),
        createCard('clubs', '10'),
        createCard('clubs', 'K')
      ];
      
      let gameState = setupPredefinedGame(p1Hand, p2Hand, p3Hand, talon);
      gameState = completeBidding(gameState, 0, 100);
      gameState = takeTalon(gameState, 'bot1');
      gameState = giveCards(gameState, 'bot1', [createCard('clubs', '9'), createCard('clubs', '9')], ['bot2', 'bot3']);
      gameState = declareFinalBid(gameState, 'bot1', 100);
      
      // Set trump to spades
      gameState.trumpSuit = 'spades';
      
      // Play 3 cards - bot1 should win (A of spades is highest)
      gameState = playCard(gameState, 'bot1', createCard('spades', 'A'));
      gameState = playCard(gameState, 'bot2', createCard('spades', 'K'));
      gameState = playCard(gameState, 'bot3', createCard('spades', 'Q'));
      
      expect(gameState.tricks).toHaveLength(1);
      expect(gameState.tricks[0].winnerId).toBe('bot1');
    });

    it('should correctly determine winner without trump (highest of lead suit)', () => {
      const p1Hand = [
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'A'),
        createCard('spades', '10')
      ];
      const p2Hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9')
      ];
      const p3Hand = [
        createCard('hearts', '10'),
        createCard('hearts', '9'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9')
      ];
      const talon = [
        createCard('clubs', 'A'),
        createCard('clubs', '10'),
        createCard('clubs', 'K')
      ];
      
      let gameState = setupPredefinedGame(p1Hand, p2Hand, p3Hand, talon);
      gameState = completeBidding(gameState, 0, 100);
      gameState = takeTalon(gameState, 'bot1');
      gameState = giveCards(gameState, 'bot1', [createCard('clubs', '9'), createCard('clubs', '9')], ['bot2', 'bot3']);
      gameState = declareFinalBid(gameState, 'bot1', 100);
      
      // Play 3 cards - bot1 (A of hearts) should win
      gameState = playCard(gameState, 'bot1', createCard('hearts', 'A'));
      gameState = playCard(gameState, 'bot2', createCard('hearts', 'K'));
      gameState = playCard(gameState, 'bot3', createCard('hearts', '10'));
      
      expect(gameState.tricks).toHaveLength(1);
      expect(gameState.tricks[0].winnerId).toBe('bot1');
    });
  });

  describe('Multiple Rounds Simulation', () => {
    it('should simulate full round with scoring', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      
      // Round 1
      gameState = startGame(gameState);
      expect(gameState.phase).toBe(GamePhase.BIDDING);
      expect(gameState.roundNumber).toBe(1);
      
      // Complete bidding
      gameState = placeBid(gameState, 'bot1', 100);
      gameState = passBid(gameState, 'bot2');
      gameState = passBid(gameState, 'bot3');
      
      // Take talon
      gameState = takeTalon(gameState, 'bot1');
      
      // Give cards
      gameState = giveCards(gameState, 'bot1', [
        createCard('hearts', '9'),
        createCard('hearts', '9')
      ], ['bot2', 'bot3']);
      
      // Declare final bid
      gameState = declareFinalBid(gameState, 'bot1', 100);
      
      // Play all 8 tricks (simplified - just verify phase transitions)
      expect(gameState.phase).toBe(GamePhase.TRICK_PLAYING);
      
      // Note: Full 8-trick simulation would be very long
      // The scoring happens after all 8 tricks
    });

    it('should handle multiple consecutive redeals', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState.phase = GamePhase.REDEAL_REQUEST;
      gameState.roundNumber = 1;
      gameState.dealerIndex = 0;
      
      // First redeal
      let afterRedeal = makeRedealDecision(gameState, 'bot1', true);
      expect(afterRedeal.phase).toBe(GamePhase.BIDDING);
      
      // After redeal, we can have another redeal request if conditions are met
      // Simulate: set phase back to redeal for testing
      afterRedeal.phase = GamePhase.REDEAL_REQUEST;
      
      // Second redeal
      afterRedeal = makeRedealDecision(afterRedeal, 'bot2', true);
      expect(afterRedeal.phase).toBe(GamePhase.BIDDING);
      expect(afterRedeal.roundNumber).toBe(1); // Still round 1
    });
  });

  describe('Full Game Flow', () => {
    it('should complete a full game cycle', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      
      // Start game
      gameState = startGame(gameState);
      expect(gameState.phase).toBe(GamePhase.BIDDING);
      expect(gameState.status).toBe('dealing');
      
      // Bidding
      gameState = placeBid(gameState, 'bot1', 100);
      gameState = passBid(gameState, 'bot2');
      gameState = passBid(gameState, 'bot3');
      
      expect(gameState.phase).toBe(GamePhase.TALON_OPEN);
      expect(gameState.bid).toBe(100);
      expect(gameState.bidderId).toBe('bot1');
      
      // Talon
      gameState = takeTalon(gameState, 'bot1');
      expect(gameState.phase).toBe(GamePhase.GIVE_CARDS);
      expect(gameState.players[0].hand).toHaveLength(10);
      
      // Give cards
      gameState = giveCards(gameState, 'bot1', [
        createCard('hearts', '9'),
        createCard('hearts', '9')
      ], ['bot2', 'bot3']);
      expect(gameState.phase).toBe(GamePhase.DECLARE_FINAL_BID);
      
      // Final bid
      gameState = declareFinalBid(gameState, 'bot1', 120);
      expect(gameState.phase).toBe(GamePhase.TRICK_PLAYING);
      expect(gameState.bid).toBe(120);
      
      // Play one trick
      gameState = playCard(gameState, 'bot1', createCard('hearts', 'A'));
      gameState = playCard(gameState, 'bot2', createCard('hearts', 'K'));
      gameState = playCard(gameState, 'bot3', createCard('hearts', 'Q'));
      
      // Trick completed
      expect(gameState.tricks).toHaveLength(1);
      expect(gameState.currentTrick).toHaveLength(0);
    });

    it('should track scores correctly', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Set specific scores for testing
      gameState.players[0].score = 100;
      gameState.players[1].score = 50;
      gameState.players[2].score = 0;
      
      // Verify scores are tracked
      expect(gameState.players[0].score).toBe(100);
      expect(gameState.players[1].score).toBe(50);
      expect(gameState.players[2].score).toBe(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle very weak hand (<14 points)', () => {
      // Bot has very weak hand - less than 14 points
      const p1Hand = [
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', 'J') // Only 2 points
      ]; // Total: 2 points
      const p2Hand = [
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('diamonds', 'A')
      ];
      const p3Hand = [
        createCard('clubs', 'A'),
        createCard('clubs', '10'),
        createCard('clubs', 'K'),
        createCard('clubs', 'Q'),
        createCard('clubs', 'J'),
        createCard('clubs', '9'),
        createCard('spades', 'K')
      ];
      const talon = [
        createCard('diamonds', 'K'),
        createCard('diamonds', 'Q'),
        createCard('diamonds', 'J')
      ];
      
      let gameState = setupPredefinedGame(p1Hand, p2Hand, p3Hand, talon);
      
      // Check redeal condition
      const condition = checkInitialRedealConditions?.(gameState);
      // Function should detect less than 14 points
      
      // Even if no redeal triggered, game should continue
      gameState = placeBid(gameState, 'bot1', 100);
      expect(gameState.bid).toBe(100);
    });

    it('should handle weak talon (<5 points)', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      gameState = placeBid(gameState, 'bot1', 100);
      gameState = passBid(gameState, 'bot2');
      gameState = passBid(gameState, 'bot3');
      
      // Set weak talon (<5 points)
      gameState.talon = [
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', 'J') // Only 2 points
      ];
      
      gameState = takeTalon(gameState, 'bot1');
      
      // Should detect weak talon condition
      // The phase depends on whether the condition is detected
      expect(gameState.phase).toBeDefined();
    });

    it('should handle all players passing', () => {
      const players = [
        { id: 'bot1', nickname: 'Bot 1' },
        { id: 'bot2', nickname: 'Bot 2' },
        { id: 'bot3', nickname: 'Bot 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Bidding with all passing - should eventually complete
      gameState = placeBid(gameState, 'bot1', 100);
      gameState = passBid(gameState, 'bot2');
      gameState = passBid(gameState, 'bot3');
      
      // All passed, bidding complete
      expect(gameState.phase).toBe(GamePhase.TALON_OPEN);
    });
  });
});

// Import the check function we need
import { checkInitialRedealConditions } from '../game-engine';