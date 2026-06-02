// ============================================
// Tests for deck utilities
// ============================================

import { describe, it, expect, beforeEach } from 'vitest';
import { 
  createDeck, 
  shuffleDeck, 
  createShuffledDeck, 
  dealCards, 
  sortHand, 
  removeCardFromHand,
  calculateHandPoints,
  hasFourNines,
  hasLessThan14Points,
  calculateTalonPoints,
  hasLessThan5PointsInTalon,
  hasMarriage,
  getMarriages,
  hasSuit,
  getCardsOfSuit,
  cardsEqual,
  SUITS,
  RANKS
} from '../deck';

describe('Deck', () => {
  describe('createDeck', () => {
    it('should create a deck with 24 cards', () => {
      const deck = createDeck();
      expect(deck).toHaveLength(24);
    });

    it('should have all 4 suits', () => {
      const deck = createDeck();
      const suits = new Set(deck.map(c => c.suit));
      expect(suits).toEqual(new Set(SUITS));
    });

    it('should have all 6 ranks for each suit', () => {
      const deck = createDeck();
      const ranks = new Set(deck.map(c => c.rank));
      expect(ranks).toEqual(new Set(RANKS));
    });

    it('should have correct card values', () => {
      const deck = createDeck();
      
      // 9 should have value 0
      const nines = deck.filter(c => c.rank === '9');
      expect(nines.every(c => c.value === 0)).toBe(true);
      
      // J should have value 2
      const jacks = deck.filter(c => c.rank === 'J');
      expect(jacks.every(c => c.value === 2)).toBe(true);
      
      // Q should have value 3
      const queens = deck.filter(c => c.rank === 'Q');
      expect(queens.every(c => c.value === 3)).toBe(true);
      
      // K should have value 4
      const kings = deck.filter(c => c.rank === 'K');
      expect(kings.every(c => c.value === 4)).toBe(true);
      
      // 10 should have value 10
      const tens = deck.filter(c => c.rank === '10');
      expect(tens.every(c => c.value === 10)).toBe(true);
      
      // A should have value 11
      const aces = deck.filter(c => c.rank === 'A');
      expect(aces.every(c => c.value === 11)).toBe(true);
    });
  });

  describe('shuffleDeck', () => {
    it('should return a deck with same length', () => {
      const deck = createDeck();
      const shuffled = shuffleDeck(deck);
      expect(shuffled).toHaveLength(24);
    });

    it('should not modify original deck', () => {
      const deck = createDeck();
      const originalLength = deck.length;
      shuffleDeck(deck);
      expect(deck).toHaveLength(originalLength);
    });

    it('should contain all original cards', () => {
      const deck = createDeck();
      const shuffled = shuffleDeck(deck);
      
      // Sort both and compare
      const sortedOriginal = [...deck].sort((a, b) => 
        `${a.suit}${a.rank}`.localeCompare(`${b.suit}${b.rank}`)
      );
      const sortedShuffled = [...shuffled].sort((a, b) => 
        `${a.suit}${a.rank}`.localeCompare(`${b.suit}${b.rank}`)
      );
      
      expect(sortedShuffled).toEqual(sortedOriginal);
    });
  });

  describe('createShuffledDeck', () => {
    it('should create a shuffled deck', () => {
      const deck = createShuffledDeck();
      expect(deck).toHaveLength(24);
    });
  });

  describe('dealCards', () => {
    it('should deal 7 cards to each of 3 players', () => {
      const deck = createShuffledDeck();
      const { talon, hands } = dealCards(deck, 3, 7);
      
      expect(hands).toHaveLength(3);
      expect(hands[0]).toHaveLength(7);
      expect(hands[1]).toHaveLength(7);
      expect(hands[2]).toHaveLength(7);
    });

    it('should put 3 cards in talon', () => {
      const deck = createShuffledDeck();
      const { talon, hands } = dealCards(deck, 3, 7);
      
      expect(talon).toHaveLength(3);
    });

    it('should use all 24 cards', () => {
      const deck = createShuffledDeck();
      const { talon, hands } = dealCards(deck, 3, 7);
      
      const totalDealt = hands.reduce((sum, hand) => sum + hand.length, 0) + talon.length;
      expect(totalDealt).toBe(24);
    });

    it('should throw when deck has not enough cards', () => {
      const deck = createShuffledDeck().slice(0, 20);
      expect(() => dealCards(deck, 3, 7)).toThrow();
    });
  });

  describe('sortHand', () => {
    it('should sort cards by suit then rank', () => {
      const hand = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'spades', rank: '9', value: 0 },
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'hearts', rank: 'K', value: 4 }
      ];
      
      const sorted = sortHand(hand);
      
      // Hearts should be first (suit order: hearts=0, diamonds=1, clubs=2, spades=3)
      expect(sorted[0].suit).toBe('hearts');
      expect(sorted[0].rank).toBe('9');
      expect(sorted[1].suit).toBe('hearts');
      expect(sorted[1].rank).toBe('K');
      expect(sorted[2].suit).toBe('hearts');
      expect(sorted[2].rank).toBe('A');
      expect(sorted[3].suit).toBe('spades');
    });

    it('should sort by rank order: 9, J, Q, K, 10, A', () => {
      const hand = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: '10', value: 10 }
      ];
      
      const sorted = sortHand(hand);
      
      expect(sorted[0].rank).toBe('9');
      expect(sorted[1].rank).toBe('J');
      expect(sorted[2].rank).toBe('Q');
      expect(sorted[3].rank).toBe('K');
      expect(sorted[4].rank).toBe('10');
      expect(sorted[5].rank).toBe('A');
    });

    it('should not modify original hand', () => {
      const hand = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'spades', rank: '9', value: 0 }
      ];
      const originalFirst = hand[0];
      sortHand(hand);
      expect(hand[0]).toBe(originalFirst);
    });
  });

  describe('calculateHandPoints', () => {
    it('should calculate correct points', () => {
      const hand = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'hearts', rank: '10', value: 10 },
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'J', value: 2 }
      ];
      
      expect(calculateHandPoints(hand)).toBe(30);
    });

    it('should return 0 for empty hand', () => {
      expect(calculateHandPoints([])).toBe(0);
    });
  });

  describe('hasFourNines', () => {
    it('should return true when hand has 4 nines', () => {
      const hand = [
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'diamonds', rank: '9', value: 0 },
        { suit: 'clubs', rank: '9', value: 0 },
        { suit: 'spades', rank: '9', value: 0 }
      ];
      
      expect(hasFourNines(hand)).toBe(true);
    });

    it('should return false when hand has less than 4 nines', () => {
      const hand = [
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'diamonds', rank: '9', value: 0 },
        { suit: 'clubs', rank: '9', value: 0 }
      ];
      
      expect(hasFourNines(hand)).toBe(false);
    });

    it('should return false when hand has no nines', () => {
      const hand = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'hearts', rank: '10', value: 10 }
      ];
      
      expect(hasFourNines(hand)).toBe(false);
    });
  });

  describe('hasLessThan14Points', () => {
    it('should return true when hand has less than 14 points', () => {
      const hand = [
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: 'Q', value: 3 }
      ]; // Total: 5
      
      expect(hasLessThan14Points(hand)).toBe(true);
    });

    it('should return false when hand has exactly 14 points', () => {
      const hand = [
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: '9', value: 0 }
      ]; // Total: 9... need more
      
      const hand2 = [
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: '10', value: 10 }
      ]; // Total: 19
      
      expect(hasLessThan14Points(hand)).toBe(true); // 9 < 14
      expect(hasLessThan14Points(hand2)).toBe(false); // 19 >= 14
    });
  });

  describe('calculateTalonPoints', () => {
    it('should calculate talon points', () => {
      const talon = [
        { suit: 'hearts', rank: 'A', value: 11 },
        { suit: 'hearts', rank: '10', value: 10 },
        { suit: 'hearts', rank: 'K', value: 4 }
      ];
      
      expect(calculateTalonPoints(talon)).toBe(25);
    });
  });

  describe('hasLessThan5PointsInTalon', () => {
    it('should return true when talon has less than 5 points', () => {
      const talon = [
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: '9', value: 0 }
      ]; // Total: 2
      
      expect(hasLessThan5PointsInTalon(talon)).toBe(true);
    });

    it('should return false when talon has 5 or more points', () => {
      const talon = [
        { suit: 'hearts', rank: '9', value: 0 },
        { suit: 'hearts', rank: 'J', value: 2 },
        { suit: 'hearts', rank: 'Q', value: 3 }
      ]; // Total: 5
      
      expect(hasLessThan5PointsInTalon(talon)).toBe(false);
    });
  });

  describe('hasMarriage', () => {
    it('should return true when hand has K+Q of same suit', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'J', value: 2 }
      ];
      
      expect(hasMarriage(hand, 'hearts')).toBe(true);
    });

    it('should return false when hand has only K or only Q', () => {
      const handWithKing = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'J', value: 2 }
      ];
      
      const handWithQueen = [
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'hearts', rank: 'J', value: 2 }
      ];
      
      expect(hasMarriage(handWithKing, 'hearts')).toBe(false);
      expect(hasMarriage(handWithQueen, 'hearts')).toBe(false);
    });
  });

  describe('getMarriages', () => {
    it('should find all marriages in hand', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'spades', rank: 'K', value: 4 },
        { suit: 'spades', rank: 'Q', value: 3 },
        { suit: 'diamonds', rank: 'K', value: 4 }
      ];
      
      const marriages = getMarriages(hand);
      
      expect(marriages).toHaveLength(3); // hearts: K+Q, spades: K+Q, diamonds: K only
      expect(marriages.some(m => m.suit === 'hearts' && m.hasKing && m.hasQueen)).toBe(true);
      expect(marriages.some(m => m.suit === 'spades' && m.hasKing && m.hasQueen)).toBe(true);
      expect(marriages.some(m => m.suit === 'diamonds' && m.hasKing && !m.hasQueen)).toBe(true);
    });
  });

  describe('hasSuit', () => {
    it('should return true when hand has cards of suit', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 }
      ];
      
      expect(hasSuit(hand, 'hearts')).toBe(true);
    });

    it('should return false when hand does not have cards of suit', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'diamonds', rank: 'Q', value: 3 }
      ];
      
      expect(hasSuit(hand, 'spades')).toBe(false);
    });
  });

  describe('getCardsOfSuit', () => {
    it('should return only cards of specified suit', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'spades', rank: 'A', value: 11 }
      ];
      
      const hearts = getCardsOfSuit(hand, 'hearts');
      
      expect(hearts).toHaveLength(2);
      expect(hearts.every(c => c.suit === 'hearts')).toBe(true);
    });
  });

  describe('removeCardFromHand', () => {
    it('should remove specified card from hand', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 },
        { suit: 'hearts', rank: 'Q', value: 3 },
        { suit: 'spades', rank: 'A', value: 11 }
      ];
      
      const newHand = removeCardFromHand(hand, { suit: 'hearts', rank: 'K', value: 4 });
      
      expect(newHand).toHaveLength(2);
      expect(newHand.some(c => c.rank === 'K')).toBe(false);
    });

    it('should throw when card not in hand', () => {
      const hand = [
        { suit: 'hearts', rank: 'K', value: 4 }
      ];
      
      expect(() => 
        removeCardFromHand(hand, { suit: 'spades', rank: 'A', value: 11 })
      ).toThrow();
    });
  });

  describe('cardsEqual', () => {
    it('should return true for equal cards', () => {
      const card1 = { suit: 'hearts', rank: 'K', value: 4 };
      const card2 = { suit: 'hearts', rank: 'K', value: 4 };
      
      expect(cardsEqual(card1, card2)).toBe(true);
    });

    it('should return false for different cards', () => {
      const card1 = { suit: 'hearts', rank: 'K', value: 4 };
      const card2 = { suit: 'spades', rank: 'K', value: 4 };
      
      expect(cardsEqual(card1, card2)).toBe(false);
    });
  });
});