import { Card, CardInTrick, Suit } from './types.js';
export declare function getCardStrength(card: Card, trumpSuit: Suit | null): number;
export declare function determineTrickWinner(cards: CardInTrick[], trumpSuit: Suit | null, leadSuit: Suit): string;
export declare function calculateTrickPoints(cards: CardInTrick[]): number;
export declare function canPlayCard(card: Card, hand: Card[], currentTrick: CardInTrick[], trumpSuit: Suit | null): {
    valid: boolean;
    reason?: string;
};
export declare function getValidCards(hand: Card[], currentTrick: CardInTrick[], trumpSuit: Suit | null): Card[];
export declare function getMarriagePoints(suit: Suit, isTrump: boolean): number;
export declare function canDeclareMarriage(playerId: string, hand: Card[], gameState: {
    currentPlayerIndex: number;
    players: {
        id: string;
        tricksWon: number;
    }[];
    trumpSuit: Suit | null;
    currentTrick: CardInTrick[];
    tricksWon: number;
    phase: string;
    rules: {
        marriageFromFirstTrick: boolean;
    };
}): {
    canDeclare: boolean;
    reason?: string;
};
export declare function isValidBid(currentBid: number, newBid: number, biddingStep: number, playerScore: number): {
    valid: boolean;
    reason?: string;
};
export declare function calculateRoundScores(gameState: {
    players: {
        id: string;
        score: number;
        tricksWon: number;
        tricks: {
            cards: {
                card: {
                    value: number;
                };
            }[];
        }[];
    }[];
    bidderId: string | null;
    bid: number;
    trumpSuit: Suit | null;
    rules: {
        barrelAt: number;
        need1005ToWin: boolean;
        roundTo5ForNonBidder: boolean;
    };
}): Map<string, number>;
export declare function isBiddingComplete(currentBid: number, passCount: number, numPlayers: number): boolean;
export declare function getNextPlayerIndex(currentIndex: number, numPlayers: number): number;
export declare function getPreviousPlayerIndex(currentIndex: number, numPlayers: number): number;
export declare function isGameOver(scores: number[], need1005ToWin: boolean): {
    isOver: boolean;
    winnerIndex?: number;
};
