export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Rank = '9' | 'J' | 'Q' | 'K' | '10' | 'A';
export interface Card {
    suit: Suit;
    rank: Rank;
    value: number;
}
export interface Marriage {
    suit: Suit;
    points: number;
}
export interface CardInTrick {
    card: Card;
    playerId: string;
}
export interface Trick {
    cards: CardInTrick[];
    winnerId: string;
    points: number;
}
export interface PlayerState {
  id: string;
  nickname: string;
  score: number;
  hand: Card[];
  tricksWon: number;
  declaredTrump?: Suit;
  isOnBarrel: boolean;
  barrelAttempts: number;
  bolts: number;
  penalties: number;
  marriagePoints: number;
}
export declare enum GamePhase {
    WAITING = "waiting",
    DEALING = "dealing",
    BIDDING = "bidding",
    TALON_OPEN = "talon_open",
    GIVE_CARDS = "give_cards",
    DECLARE_FINAL_BID = "declare_final_bid",
    TRICK_PLAYING = "trick_playing",
    SCORING = "scoring",
    ROUND_FINISHED = "round_finished"
}
export type GameStatus = 'waiting' | 'dealing' | 'bidding' | 'discard' | 'playing' | 'scoring' | 'finished';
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
export interface GameLogEntry {
    timestamp: number;
    playerId?: string | null;
    action: string;
    data: unknown;
    description: string;
}
export interface GameState {
    id: string;
    status: GameStatus;
    phase: GamePhase;
    players: PlayerState[];
    dealerIndex: number;
    currentPlayerIndex: number;
    bid: number;
    bidderId: string | null;
    passCount: number;
    trumpSuit: Suit | null;
    tricks: Trick[];
    currentTrick: CardInTrick[];
    talon: Card[];
    discard: Card[];
    roundNumber: number;
    goldenKon: boolean;
    goldenKonWon: boolean;
    rules: RuleSet;
    logs: GameLogEntry[];
    createdAt: number;
    updatedAt: number;
}
export type GameActionType = 'START_GAME' | 'DEAL_CARDS' | 'BID' | 'PASS' | 'TAKE_TALON' | 'DISCARD_CARDS' | 'DECLARE_FINAL_BID' | 'PLAY_CARD' | 'DECLARE_MARRIAGE' | 'FINISH_TRICK' | 'SCORE_ROUND' | 'NEXT_ROUND' | 'GAME_OVER';
export interface GameAction {
    type: GameActionType;
    playerId: string;
    timestamp: number;
}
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
export type AnyGameAction = GameAction | BidAction | PassAction | TakeTalonAction | DiscardAction | DeclareFinalBidAction | PlayCardAction | DeclareMarriageAction;
export declare const SUIT_SYMBOLS: Record<Suit, string>;
export declare const RANK_DISPLAY: Record<Rank, string>;
export declare const CARD_VALUES: Record<Rank, number>;
export declare const MARRIAGE_POINTS: Record<Suit, {
    notrump: number;
    trump: number;
}>;
