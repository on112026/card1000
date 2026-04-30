"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARRIAGE_POINTS = exports.CARD_VALUES = exports.RANK_DISPLAY = exports.SUIT_SYMBOLS = exports.GamePhase = void 0;
var GamePhase;
(function (GamePhase) {
    GamePhase["WAITING"] = "waiting";
    GamePhase["DEALING"] = "dealing";
    GamePhase["BIDDING"] = "bidding";
    GamePhase["TALON_OPEN"] = "talon_open";
    GamePhase["GIVE_CARDS"] = "give_cards";
    GamePhase["DECLARE_FINAL_BID"] = "declare_final_bid";
    GamePhase["TRICK_PLAYING"] = "trick_playing";
    GamePhase["SCORING"] = "scoring";
    GamePhase["ROUND_FINISHED"] = "round_finished";
})(GamePhase || (exports.GamePhase = GamePhase = {}));
exports.SUIT_SYMBOLS = {
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
    spades: '♠'
};
exports.RANK_DISPLAY = {
    '9': '9',
    'J': 'J',
    'Q': 'Q',
    'K': 'K',
    '10': '10',
    'A': 'A'
};
exports.CARD_VALUES = {
    '9': 0,
    'J': 2,
    'Q': 3,
    'K': 4,
    '10': 10,
    'A': 11
};
exports.MARRIAGE_POINTS = {
    hearts: { notrump: 40, trump: 60 },
    diamonds: { notrump: 40, trump: 60 },
    clubs: { notrump: 40, trump: 80 },
    spades: { notrump: 40, trump: 100 }
};
//# sourceMappingURL=types.js.map