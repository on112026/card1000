// ============================================
// Core Types for Thousand Card Game
// ============================================

// Card suits
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

// Card ranks
export type Rank = '9' | 'J' | 'Q' | 'K' | '10' | 'A';

// Card with suit and rank
export interface Card {
  suit: Suit;
  rank: Rank;
  value: number;  // Point value: 0, 2, 3, 4, 10, 11
}

// Marriage (marry) - king + queen of same suit
export interface Marriage {
  suit: Suit;
  points: number;  // 40/60/80/100 depending on trump
}

// Card played in a trick with player info
export interface CardInTrick {
  card: Card;
  playerId: string;
}

// A completed trick
export interface Trick {
  cards: CardInTrick[];
  winnerId: string;
  points: number;
  marriageBonusOwnerId?: string;  // Player who declared marriage and played first K/Q
  marriagePoints?: number;        // Bonus points from that marriage
}

// Player state during a game
export interface PlayerState {
  id: string;
  nickname: string;
  score: number;           // Total score (with barrel, penalties, etc.)
  hand: Card[];            // Current hand cards
  tricksWon: number;       // Number of tricks won (for marriage declaration)
  declaredTrump?: Suit;   // Declared trump suit
  isOnBarrel: boolean;     // Sitting on barrel (>=880)
  barrelAttempts: number; // How many times sat on barrel
  bolts: number;           // Number of bolts (0s)
  penalties: number;
  marriagePoints: number;  // Bonus points from declared marriages
  marriageSuit?: Suit;    // Suit of the declared marriage (to check if K/Q played)
}

// Game phases (FSM states)
export enum GamePhase {
  WAITING = 'waiting',
  DEALING = 'dealing',
  BIDDING = 'bidding',
  TALON_OPEN = 'talon_open',
  GIVE_CARDS = 'give_cards',
  DECLARE_FINAL_BID = 'declare_final_bid',
  TRICK_PLAYING = 'trick_playing',
  SCORING = 'scoring',
  ROUND_FINISHED = 'round_finished',
  REDEAL_REQUEST = 'redeal_request'
}

// Game status
export type GameStatus = 
  | 'waiting'
  | 'dealing'
  | 'bidding'
  | 'discard'
  | 'playing'
  | 'scoring'
  | 'finished';

// Rule set - customizable game rules
export interface RuleSet {
  maxPlayers: 3 | 4;
  allow4thOnTalon: boolean;
  biddingStep: number;
  barrelAt: number;
  need1005ToWin: boolean;
  goldenKonFirst3Rounds: boolean;
  boltAfter3Zeros: 'none' | 'any' | 'consecutive';
  marriageFromFirstTrick: boolean;
  fourNinesPenaltyOrBonus: 'none' | '360' | '200' | '100' | '-360';
  darkBidAllowed: boolean;
  allowDarkMarriage: boolean;
  talonSwapRequired: boolean;
  roundTo5ForNonBidder: boolean;
  customTrumpPoints?: Record<Suit, number>;
}

// Game log entry for auditing
export interface GameLogEntry {
  timestamp: number;
  playerId?: string | null;
  action: string;      // "bid", "pass", "play_card", "declare_trump", "score", etc.
  data: unknown;       // Details (cards, points, etc.)
  description: string; // Human-readable description
}

// Main game state
export interface GameState {
  id: string;
  status: GameStatus;
  phase: GamePhase;
  players: PlayerState[];
  dealerIndex: number;
  currentPlayerIndex: number;
  bid: number;              // Current bid in bidding
  bidderId: string | null; // Who won the bid
  passCount: number;         // Number of consecutive passes in current bidding
  passedPlayers: string[];   // Players who passed during bidding (excluded from trading)
  trumpSuit: Suit | null;
  trumpDeclaredBy: string | null; // Player who declared/established the trump
  tricks: Trick[];         // All played tricks
  currentTrick: CardInTrick[]; // Current trick (up to 3 cards)
  talon: Card[];           // Talon (3 cards)
  discard: Card[];         // Cards discarded to opponents
  roundNumber: number;
  goldenKon: boolean;      // Golden kon (last 3 rounds)
  goldenKonWon: boolean;   // Whether someone took their bid during golden kon
  rules: RuleSet;           // Selected rule set
  logs: GameLogEntry[];     // Full audit log
  createdAt: number;
  updatedAt: number;
  redealAllowedForPlayerId?: string; // ID of player who can make redeal decision
  redealCondition?: {
    condition: 'four_nines' | 'less_than_14_points' | 'less_than_5_talon';
    reason: string;
  }; // Store the redeal condition for display
}

// Action types for game events
export type GameActionType =
  | 'START_GAME'
  | 'DEAL_CARDS'
  | 'BID'
  | 'PASS'
  | 'TAKE_TALON'
  | 'DISCARD_CARDS'
  | 'DECLARE_FINAL_BID'
  | 'PLAY_CARD'
  | 'DECLARE_MARRIAGE'
  | 'FINISH_TRICK'
  | 'SCORE_ROUND'
  | 'NEXT_ROUND'
  | 'GAME_OVER'
  | 'REDEAL_REQUEST'
  | 'REDEAL_DECISION';

// Base game action interface
export interface GameAction {
  type: GameActionType;
  playerId: string;
  timestamp: number;
}

// Specific action payloads
export interface BidAction extends GameAction {
  type: 'BID';
  amount: number;
}

export interface PassAction extends GameAction {
  type: 'PASS';
}

export interface TakeTalonAction extends GameAction {
  type: 'TAKE_TALON';
}

export interface DiscardAction extends GameAction {
  type: 'DISCARD_CARDS';
  cards: Card[];
  targetPlayerIds: string[];
}

export interface DeclareFinalBidAction extends GameAction {
  type: 'DECLARE_FINAL_BID';
  amount: number;
}

export interface PlayCardAction extends GameAction {
  type: 'PLAY_CARD';
  card: Card;
}

export interface DeclareMarriageAction extends GameAction {
  type: 'DECLARE_MARRIAGE';
  suit: Suit;
}

export interface RedealAction extends GameAction {
  type: 'REDEAL_DECISION';
  wantRedeal: boolean;
}

export type AnyGameAction =
  | GameAction
  | BidAction
  | PassAction
  | TakeTalonAction
  | DiscardAction
  | DeclareFinalBidAction
  | PlayCardAction
  | DeclareMarriageAction
  | RedealAction;

// Helper type for suit display
export const SUIT_SYMBOLS: Record<Suit, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠'
};

// Helper type for rank display
export const RANK_DISPLAY: Record<Rank, string> = {
  '9': '9',
  'J': 'J',
  'Q': 'Q',
  'K': 'K',
  '10': '10',
  'A': 'A'
};

// Card points values
export const CARD_VALUES: Record<Rank, number> = {
  '9': 0,
  'J': 2,
  'Q': 3,
  'K': 4,
  '10': 10,
  'A': 11
};

// Marriage points by suit (declaring new trump)
export const MARRIAGE_POINTS: Record<Suit, number> = {
  spades: 40,   // ♠ Пики
  clubs: 60,    // ♣ Трефы
  diamonds: 80,  // ♦ Бубны
  hearts: 100    // ♥ Черви
};
