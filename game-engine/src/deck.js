"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RANKS = exports.SUITS = void 0;
exports.createDeck = createDeck;
exports.shuffleDeck = shuffleDeck;
exports.createShuffledDeck = createShuffledDeck;
exports.dealCards = dealCards;
exports.sortHand = sortHand;
exports.cardToString = cardToString;
exports.cardsEqual = cardsEqual;
exports.handContainsCard = handContainsCard;
exports.removeCardFromHand = removeCardFromHand;
exports.getCardsOfSuit = getCardsOfSuit;
exports.hasSuit = hasSuit;
exports.hasTrump = hasTrump;
exports.calculateHandPoints = calculateHandPoints;
exports.hasFourNines = hasFourNines;
exports.hasLessThan14Points = hasLessThan14Points;
exports.getMarriages = getMarriages;
exports.hasMarriage = hasMarriage;
const types_js_1 = require("./types.js");
exports.SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
exports.RANKS = ['9', 'J', 'Q', 'K', '10', 'A'];
function createDeck() {
    const deck = [];
    for (const suit of exports.SUITS) {
        for (const rank of exports.RANKS) {
            deck.push({
                suit,
                rank,
                value: types_js_1.CARD_VALUES[rank]
            });
        }
    }
    return deck;
}
function shuffleDeck(deck) {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}
function createShuffledDeck() {
    return shuffleDeck(createDeck());
}
function dealCards(deck, numPlayers, cardsPerPlayer) {
    const totalCardsNeeded = numPlayers * cardsPerPlayer + 3;
    if (deck.length < totalCardsNeeded) {
        throw new Error(`Not enough cards in deck. Need ${totalCardsNeeded}, have ${deck.length}`);
    }
    const hands = Array.from({ length: numPlayers }, () => []);
    let deckIndex = 0;
    for (let round = 0; round < cardsPerPlayer; round++) {
        for (let player = 0; player < numPlayers; player++) {
            hands[player].push(deck[deckIndex++]);
        }
    }
    const talon = deck.slice(deckIndex, deckIndex + 3);
    return { talon, hands };
}
function sortHand(hand) {
    const suitOrder = {
        hearts: 0,
        diamonds: 1,
        clubs: 2,
        spades: 3
    };
    const rankOrder = {
        '9': 0,
        'J': 1,
        'Q': 2,
        'K': 3,
        '10': 4,
        'A': 5
    };
    return [...hand].sort((a, b) => {
        const suitDiff = suitOrder[a.suit] - suitOrder[b.suit];
        if (suitDiff !== 0)
            return suitDiff;
        return rankOrder[a.rank] - rankOrder[b.rank];
    });
}
function cardToString(card) {
    const suitSymbols = {
        hearts: '♥',
        diamonds: '♦',
        clubs: '♣',
        spades: '♠'
    };
    return `${card.rank}${suitSymbols[card.suit]}`;
}
function cardsEqual(a, b) {
    return a.suit === b.suit && a.rank === b.rank;
}
function handContainsCard(hand, card) {
    return hand.some(c => cardsEqual(c, card));
}
function removeCardFromHand(hand, card) {
    const index = hand.findIndex(c => cardsEqual(c, card));
    if (index === -1) {
        throw new Error('Card not found in hand');
    }
    const newHand = [...hand];
    newHand.splice(index, 1);
    return newHand;
}
function getCardsOfSuit(hand, suit) {
    return hand.filter(card => card.suit === suit);
}
function hasSuit(hand, suit) {
    return hand.some(card => card.suit === suit);
}
function hasTrump(hand, trumpSuit) {
    return hasSuit(hand, trumpSuit);
}
function calculateHandPoints(hand) {
    return hand.reduce((sum, card) => sum + card.value, 0);
}
function hasFourNines(hand) {
    const nines = hand.filter(card => card.rank === '9');
    return nines.length >= 4;
}
function hasLessThan14Points(hand) {
    return calculateHandPoints(hand) < 14;
}
function getMarriages(hand) {
    const marriages = [];
    for (const suit of exports.SUITS) {
        const suitCards = getCardsOfSuit(hand, suit);
        const hasKing = suitCards.some(card => card.rank === 'K');
        const hasQueen = suitCards.some(card => card.rank === 'Q');
        if (hasKing || hasQueen) {
            marriages.push({ suit, hasKing, hasQueen });
        }
    }
    return marriages;
}
function hasMarriage(hand, suit) {
    const suitCards = getCardsOfSuit(hand, suit);
    const hasKing = suitCards.some(card => card.rank === 'K');
    const hasQueen = suitCards.some(card => card.rank === 'Q');
    return hasKing && hasQueen;
}
//# sourceMappingURL=deck.js.map