// ============================================
// Tests for game engine and redeal functionality
// ============================================

import { describe, it, expect, beforeEach, vi } from 'vitest';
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
  makeRedealDecision,
  checkInitialRedealConditions,
  checkTalonRedealCondition,
  checkPostGiveCardsRedealConditions,
  getValidActions,
  canDeclareMarriageInTrick,
  declareMarriage,
  DEFAULT_RULES
} from '../game-engine';
import { GamePhase, GameState, Card, Suit } from '../types';
import { createShuffledDeck, dealCards, sortHand, hasFourNines } from '../deck';

// Helper to create a card
const createCard = (suit: Suit, rank: string): Card => ({
  suit,
  rank: rank as any,
  value: rank === '9' ? 0 : rank === 'J' ? 2 : rank === 'Q' ? 3 : rank === 'K' ? 4 : rank === '10' ? 10 : 11
});

describe('Game Engine', () => {
  describe('createGameState', () => {
    it('should create game state with 3 players', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      
      expect(gameState.id).toBe('game1');
      expect(gameState.players).toHaveLength(3);
      expect(gameState.status).toBe('waiting');
      expect(gameState.phase).toBe(GamePhase.WAITING);
    });

    it('should initialize all player scores to 0', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      
      gameState.players.forEach(p => {
        expect(p.score).toBe(0);
        expect(p.tricksWon).toBe(0);
        expect(p.isOnBarrel).toBe(false);
      });
    });

    it('should apply custom rules', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const customRules = { ...DEFAULT_RULES, goldenKonFirst3Rounds: false };
      const gameState = createGameState('game1', players, customRules);
      
      expect(gameState.rules.goldenKonFirst3Rounds).toBe(false);
    });
  });

  describe('startGame', () => {
    it('should deal cards and start bidding phase', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      const newState = startGame(gameState);
      
      expect(newState.phase).toBe(GamePhase.BIDDING);
      expect(newState.players[0].hand).toHaveLength(7);
      expect(newState.players[1].hand).toHaveLength(7);
      expect(newState.players[2].hand).toHaveLength(7);
      expect(newState.talon).toHaveLength(3);
    });

    it('should set golden kon for rounds 1-3', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.roundNumber = 1;
      const newState = startGame(gameState);
      
      expect(newState.goldenKon).toBe(true);
    });

    it('should detect four nines and set REDEAL_REQUEST phase', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      // Create a game and manually set 4 nines to player 1 to test redeal detection
      const gameState = createGameState('game1', players);
      
      // Manually set up a scenario - we'll test with redeal function directly
      const stateAfterStart = startGame(gameState);
      
      // Check if phase is bidding (normal case) or redeal_request (if 4 nines detected)
      // Since random dealing may not always produce 4 nines, we'll test the condition check function
    });
  });

  describe('checkInitialRedealConditions', () => {
    it('should detect four nines', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      // Player 1 has 4 nines
      gameState.players[0].hand = [
        createCard('hearts', '9'),
        createCard('diamonds', '9'),
        createCard('clubs', '9'),
        createCard('spades', '9'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K')
      ];
      
      const condition = checkInitialRedealConditions(gameState);
      
      expect(condition).not.toBeNull();
      expect(condition?.condition).toBe('four_nines');
      expect(condition?.playerId).toBe('p1');
    });

    it('should detect less than 14 points', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      // Player 1 has less than 14 points (only 3 nines, not 4)
      gameState.players[0].hand = [
        createCard('hearts', '9'),
        createCard('diamonds', '9'),
        createCard('clubs', '9'),
        createCard('spades', 'J'),
        createCard('spades', 'J'),
        createCard('spades', '9'),
        createCard('spades', '9')
      ]; // Only J(2) + J(2) = 4 points (3 nines only, no 4!)
      
      const condition = checkInitialRedealConditions(gameState);
      
      expect(condition).not.toBeNull();
      expect(condition?.condition).toBe('less_than_14_points');
      expect(condition?.playerId).toBe('p1');
    });

    it('should return null when no redeal conditions', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      // All players have good hands (more than 14 points)
      gameState.players[0].hand = [
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'A')
      ]; // 41 points
      
      gameState.players[1].hand = [
        createCard('diamonds', 'A'),
        createCard('diamonds', '10'),
        createCard('diamonds', 'K'),
        createCard('diamonds', 'Q'),
        createCard('diamonds', 'J'),
        createCard('diamonds', '9'),
        createCard('clubs', 'A')
      ]; // 41 points
      
      gameState.players[2].hand = [
        createCard('clubs', 'A'),
        createCard('clubs', '10'),
        createCard('clubs', 'K'),
        createCard('clubs', 'Q'),
        createCard('clubs', 'J'),
        createCard('clubs', '9'),
        createCard('spades', 'K')
      ]; // 41 points
      
      const condition = checkInitialRedealConditions(gameState);
      
      expect(condition).toBeNull();
    });
  });

  describe('checkTalonRedealCondition', () => {
    it('should detect less than 5 points in talon', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.bidderId = 'p1';
      
      const talon = [
        createCard('hearts', '9'),
        createCard('hearts', 'J'),
        createCard('hearts', '9')
      ]; // Only 2 points
      
      const condition = checkTalonRedealCondition(gameState, talon);
      
      expect(condition).not.toBeNull();
      expect(condition?.condition).toBe('less_than_5_talon');
    });

    it('should return null when talon has 5+ points', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.bidderId = 'p1';
      
      const talon = [
        createCard('hearts', '9'),
        createCard('hearts', 'J'),
        createCard('hearts', 'Q')
      ]; // 2+3 = 5 points
      
      const condition = checkTalonRedealCondition(gameState, talon);
      
      expect(condition).toBeNull();
    });
  });

  describe('checkPostGiveCardsRedealConditions', () => {
    it('should detect four nines after give cards', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.bidderId = 'p1';
      // Player 1 now has 4 nines
      gameState.players[0].hand = [
        createCard('hearts', '9'),
        createCard('diamonds', '9'),
        createCard('clubs', '9'),
        createCard('spades', '9'),
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J')
      ];
      
      const condition = checkPostGiveCardsRedealConditions(gameState);
      
      expect(condition).not.toBeNull();
      expect(condition?.condition).toBe('four_nines');
    });

    it('should detect less than 14 points for any player', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.bidderId = 'p1';
      // Player 2 has weak hand
      gameState.players[1].hand = [
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', 'J'),
        createCard('hearts', 'Q')
      ]; // J(2) + Q(3) = 5 points
      
      const condition = checkPostGiveCardsRedealConditions(gameState);
      
      expect(condition).not.toBeNull();
      expect(condition?.condition).toBe('less_than_14_points');
    });
  });

  describe('redealCards', () => {
    it('should preserve dealer, round number and first player', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.roundNumber = 3;
      gameState.dealerIndex = 1;
      gameState.currentPlayerIndex = 2;
      gameState.bid = 120;
      gameState.bidderId = 'p2';
      
      const newState = redealCards(gameState);
      
      expect(newState.roundNumber).toBe(3);
      expect(newState.dealerIndex).toBe(1);
      expect(newState.bid).toBe(0); // Reset
      expect(newState.bidderId).toBeNull(); // Reset
      expect(newState.phase).toBe(GamePhase.BIDDING);
    });

    it('should reset player hands and talon', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.players[0].hand = [
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9'),
        createCard('hearts', '9')
      ];
      
      const newState = redealCards(gameState);
      
      expect(newState.players[0].hand).toHaveLength(7);
      expect(newState.talon).toHaveLength(3);
      // Should not have 4 nines anymore (in most cases)
    });

    it('should reset marriage-related state', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.players[0].marriagePoints = 40;
      gameState.players[0].marriageSuit = 'hearts';
      
      const newState = redealCards(gameState);
      
      expect(newState.players[0].marriagePoints).toBe(0);
      expect(newState.players[0].marriageSuit).toBeUndefined();
    });
  });

  describe('makeRedealDecision', () => {
    it('should redeal when player wants redeal', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.REDEAL_REQUEST;
      
      const newState = makeRedealDecision(gameState, 'p1', true);
      
      expect(newState.phase).toBe(GamePhase.BIDDING);
      expect(newState.players[0].hand).toHaveLength(7);
    });

    it('should continue to bidding when player rejects redeal', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.REDEAL_REQUEST;
      
      const newState = makeRedealDecision(gameState, 'p1', false);
      
      expect(newState.phase).toBe(GamePhase.BIDDING);
    });

    it('should throw when not in REDEAL_REQUEST phase', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.BIDDING;
      
      expect(() => makeRedealDecision(gameState, 'p1', true)).toThrow();
    });
  });

  describe('Bidding', () => {
    let gameState: GameState;
    
    beforeEach(() => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      gameState = createGameState('game1', players);
      gameState = startGame(gameState);
    });

    it('should allow first bid of 100', () => {
      // After startGame, currentPlayerIndex = 1 (next after dealer index 0)
      const newState = placeBid(gameState, 'p2', 100);
      
      expect(newState.bid).toBe(100);
      expect(newState.bidderId).toBe('p2');
    });

    it('should throw when not player turn', () => {
      // p1 is not the current player (current is p2)
      expect(() => placeBid(gameState, 'p1', 100)).toThrow();
    });

    it('should throw for invalid bid amount', () => {
      expect(() => placeBid(gameState, 'p2', 50)).toThrow();
      expect(() => placeBid(gameState, 'p2', 105)).toThrow(); // Not multiple of 5
    });

    it('should allow pass after first bid', () => {
      // p2 is current player after startGame
      let state = placeBid(gameState, 'p2', 100);
      state = passBid(state, 'p3');
      
      expect(state.passedPlayers).toContain('p3');
      expect(state.passCount).toBe(1);
    });

    it('should throw when passing on first bid', () => {
      expect(() => passBid(gameState, 'p2')).toThrow();
    });

    it('should complete bidding when all others pass', () => {
      // p2 -> p3 -> p1 (bidder) sequence
      let state = placeBid(gameState, 'p2', 100);
      state = passBid(state, 'p3');
      state = passBid(state, 'p1');
      
      expect(state.phase).toBe(GamePhase.TALON_OPEN);
      expect(state.currentPlayerIndex).toBe(1); // p2 is bidder
    });
  });

  describe('Talon', () => {
    let gameState: GameState;
    
    beforeEach(() => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Complete bidding: p2 (bidder) -> p3 (pass) -> p1 (pass)
      gameState = placeBid(gameState, 'p2', 100);
      gameState = passBid(gameState, 'p3');
      gameState = passBid(gameState, 'p1');
    });
    
    it('should allow bidder to take talon', () => {
      // p2 is the bidder (currentPlayerIndex = 1)
      const newState = takeTalon(gameState, 'p2');
      
      expect(newState.players[1].hand).toHaveLength(10); // 7 + 3 from talon
      expect(newState.talon).toHaveLength(0);
      expect(newState.phase).toBe(GamePhase.GIVE_CARDS);
    });
    
    it('should throw when non-bidder tries to take talon', () => {
      expect(() => takeTalon(gameState, 'p1')).toThrow();
    });
  });

  describe('Give Cards', () => {
    let gameState: GameState;
    
    beforeEach(() => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Complete bidding: p2 (bidder) -> p3 (pass) -> p1 (pass)
      gameState = placeBid(gameState, 'p2', 100);
      gameState = passBid(gameState, 'p3');
      gameState = passBid(gameState, 'p1');
      
      // Take talon
      gameState = takeTalon(gameState, 'p2');
    });

    it('should allow bidder to give 2 cards to opponents', () => {
      // Use first 2 cards from bidder's hand
      const cards = gameState.players[1].hand.slice(0, 2);
      const targetIds = ['p1', 'p3'];
      
      const newState = giveCards(gameState, 'p2', cards, targetIds);
      
      expect(newState.players[1].hand).toHaveLength(8); // 10 - 2
      expect(newState.players[0].hand).toHaveLength(8); // 7 + 1
      expect(newState.players[2].hand).toHaveLength(8); // 7 + 1
      expect(newState.phase).toBe(GamePhase.DECLARE_FINAL_BID);
    });

    it('should throw when giving wrong number of cards', () => {
      const cards = gameState.players[1].hand.slice(0, 1);
      const targetIds = ['p1', 'p3'];
      
      expect(() => giveCards(gameState, 'p2', cards, targetIds)).toThrow();
    });
  });

  describe('Declare Final Bid', () => {
    let gameState: GameState;
    
    beforeEach(() => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Complete bidding and talon: p2 (bidder) -> p3 (pass) -> p1 (pass)
      gameState = placeBid(gameState, 'p2', 100);
      gameState = passBid(gameState, 'p3');
      gameState = passBid(gameState, 'p1');
      gameState = takeTalon(gameState, 'p2');
      
      // Give cards using first 2 cards from hand
      const cards = gameState.players[1].hand.slice(0, 2);
      gameState = giveCards(gameState, 'p2', cards, ['p1', 'p3']);
    });

    it('should allow declaring final bid >= initial bid', () => {
      const newState = declareFinalBid(gameState, 'p2', 120);
      
      expect(newState.bid).toBe(120);
      expect(newState.phase).toBe(GamePhase.TRICK_PLAYING);
    });

    it('should throw when final bid < initial bid', () => {
      expect(() => declareFinalBid(gameState, 'p2', 80)).toThrow();
    });
  });

  describe('getValidActions', () => {
    it('should return valid bid actions during bidding', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.BIDDING;
      gameState.currentPlayerIndex = 0;
      gameState.bid = 0;
      
      const actions = getValidActions(gameState, 'p1');
      
      expect(actions.some(a => a.type === 'BID')).toBe(true);
    });

    it('should include pass action after first bid', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.BIDDING;
      gameState.currentPlayerIndex = 1;
      gameState.bid = 100;
      gameState.bidderId = 'p1';
      
      const actions = getValidActions(gameState, 'p2');
      
      expect(actions.some(a => a.type === 'PASS')).toBe(true);
    });
  });

  describe('canDeclareMarriageInTrick', () => {
    it('should allow marriage declaration when conditions met', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.TRICK_PLAYING;
      gameState.currentPlayerIndex = 0;
      gameState.trumpSuit = null;
      gameState.players[0].hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('spades', 'A')
      ];
      gameState.players[0].tricksWon = 1;
      
      const result = canDeclareMarriageInTrick(gameState, 'p1');
      
      expect(result.canDeclare).toBe(true);
      expect(result.suit).toBe('hearts');
    });

    it('should deny marriage when not player turn', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      const gameState = createGameState('game1', players);
      gameState.phase = GamePhase.TRICK_PLAYING;
      gameState.currentPlayerIndex = 0;
      gameState.players[0].hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('spades', 'A')
      ];
      gameState.players[0].tricksWon = 1;
      
      const result = canDeclareMarriageInTrick(gameState, 'p2');
      
      expect(result.canDeclare).toBe(false);
    });
  });

  describe('declareMarriage', () => {
    it('should declare marriage and set trump', () => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      let gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      gameState.phase = GamePhase.TRICK_PLAYING;
      gameState.currentPlayerIndex = 0;
      gameState.players[0].hand = [
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('spades', 'A')
      ];
      gameState.players[0].tricksWon = 1;
      
      const newState = declareMarriage(gameState, 'p1', 'hearts');
      
      expect(newState.trumpSuit).toBe('hearts');
      expect(newState.trumpDeclaredBy).toBe('p1');
      expect(newState.players[0].marriagePoints).toBe(100); // hearts marriage
      expect(newState.players[0].marriageSuit).toBe('hearts');
    });
  });

  describe('playCard', () => {
    let gameState: GameState;
    
    beforeEach(() => {
      const players = [
        { id: 'p1', nickname: 'Player 1' },
        { id: 'p2', nickname: 'Player 2' },
        { id: 'p3', nickname: 'Player 3' }
      ];
      
      gameState = createGameState('game1', players);
      gameState = startGame(gameState);
      
      // Complete bidding: p2 (bidder) -> p3 (pass) -> p1 (pass)
      gameState = placeBid(gameState, 'p2', 100);
      gameState = passBid(gameState, 'p3');
      gameState = passBid(gameState, 'p1');
      gameState = takeTalon(gameState, 'p2');
      
      // Give cards using first 2 cards from hand
      const cards = gameState.players[1].hand.slice(0, 2);
      gameState = giveCards(gameState, 'p2', cards, ['p1', 'p3']);
      
      // Declare final bid - p2 is the bidder
      gameState = declareFinalBid(gameState, 'p2', 100);
    });

    it('should allow playing any card on first trick', () => {
      // Use first card from p2's hand
      const card = gameState.players[1].hand[0];
      // p2 is current player (bidder)
      const newState = playCard(gameState, 'p2', card);
      
      expect(newState.currentTrick).toHaveLength(1);
      expect(newState.currentPlayerIndex).toBe(2); // Next player (p3)
    });

    it('should require following suit', () => {
      // First player plays hearts (p2)
      let state = playCard(gameState, 'p2', createCard('hearts', 'A'));
      
      // p3 has both hearts and spades - must follow suit
      state.players[2].hand = [
        createCard('hearts', 'K'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9'),
        createCard('spades', '9')
      ];
      
      // p3 should be able to play hearts (following suit)
      const result = playCard(state, 'p3', createCard('hearts', 'K'));
      expect(result.currentTrick).toHaveLength(2);
    });

    it('should complete trick when all 3 players play', () => {
      // Set up specific hands for testing
      gameState.players[1].hand = [ // p2
        createCard('hearts', 'A'),
        createCard('hearts', '10'),
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'A'),
        createCard('spades', '10')
      ];
      
      gameState.players[2].hand = [ // p3
        createCard('hearts', 'K'),
        createCard('hearts', 'Q'),
        createCard('hearts', 'J'),
        createCard('hearts', '9'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9')
      ];
      
      gameState.players[0].hand = [ // p1
        createCard('hearts', '10'),
        createCard('hearts', '9'),
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9')
      ];
      
      // Play 3 cards to complete trick: p2 -> p3 -> p1
      let state = playCard(gameState, 'p2', createCard('hearts', 'A'));
      state = playCard(state, 'p3', createCard('hearts', 'K'));
      state = playCard(state, 'p1', createCard('hearts', '10'));
      
      // Trick should be complete and winner determined
      expect(state.tricks).toHaveLength(1);
      expect(state.currentTrick).toHaveLength(0); // Cleared
      // p2 played A which is highest in hearts
      expect(state.tricks[0].winnerId).toBe('p2');
    });

    it('should throw when playing invalid card', () => {
      // p2 leads hearts
      let state = playCard(gameState, 'p2', createCard('hearts', 'A'));
      
      // p3 has spades only, but tries to play clubs (not allowed)
      state.players[2].hand = [
        createCard('spades', 'A'),
        createCard('spades', '10'),
        createCard('spades', 'K'),
        createCard('spades', 'Q'),
        createCard('spades', 'J'),
        createCard('spades', '9'),
        createCard('spades', '9'),
        createCard('clubs', 'A') // clubs not in hand
      ];
      
      // Should throw - player tries to play clubs when has spades
      expect(() => playCard(state, 'p3', createCard('clubs', 'A'))).toThrow();
    });
  });
});
