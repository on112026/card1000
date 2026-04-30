import { Card, Suit, Rank } from './types.js';
export declare const SUITS: Suit[];
export declare const RANKS: Rank[];
export declare function createDeck(): Card[];
export declare function shuffleDeck(deck: Card[]): Card[];
export declare function createShuffledDeck(): Card[];
export declare function dealCards(deck: Card[], numPlayers: number, cardsPerPlayer: number): {
    talon: Card[];
    hands: Card[][];
};
export declare function sortHand(hand: Card[]): Card[];
export declare function cardToString(card: Card): string;
export declare function cardsEqual(a: Card, b: Card): boolean;
export declare function handContainsCard(hand: Card[], card: Card): boolean;
export declare function removeCardFromHand(hand: Card[], card: Card): Card[];
export declare function getCardsOfSuit(hand: Card[], suit: Suit): Card[];
export declare function hasSuit(hand: Card[], suit: Suit): boolean;
export declare function hasTrump(hand: Card[], trumpSuit: Suit): boolean;
export declare function calculateHandPoints(hand: Card[]): number;
export declare function hasFourNines(hand: Card[]): boolean;
export declare function hasLessThan14Points(hand: Card[]): boolean;
export declare function getMarriages(hand: Card[]): {
    suit: Suit;
    hasKing: boolean;
    hasQueen: boolean;
}[];
export declare function hasMarriage(hand: Card[], suit: Suit): boolean;
