// ============================================
// Main Game Engine for Thousand card game
// Full implementation with all rules
// ============================================

import { GameState, GamePhase, GameStatus, PlayerState, RuleSet, GameLogEntry, AnyGameAction, Suit } from './types';
import { createShuffledDeck, dealCards, sortHand, removeCardFromHand, calculateHandPoints, hasFourNines, hasLessThan14Points, hasMarriage, calculateTalonPoints, hasLessThan5PointsInTalon } from './deck';
import { determineTrickWinner, calculateTrickPoints, canPlayCard, isValidBid, isBiddingComplete, getNextPlayerIndex, isGameOver, getValidCards, getMarriagePoints } from './trick';

// Import functions that we'll re-export (avoid circular calls)
// These are the actual implementations

// Extended types for replay system
export interface ReplayEvent {
  timestamp: number;
  action: string;
  playerId?: string;
  data: any;
  gameStateSnapshot?: GameState;
}

// Replay storage (in production, use database)
const replayEvents: Map<string, ReplayEvent[]> = new Map();

// Default rule set
export const DEFAULT_RULES: RuleSet = {
  maxPlayers: 3,
  allow4thOnTalon: false,
  biddingStep: 5,
  barrelAt: 880,
  need1005ToWin: false,
  goldenKonFirst3Rounds: true,
  boltAfter3Zeros: 'any', // 'none' | 'any' | 'consecutive' - 'any' means 3 non-consecutive zero rounds = 120 penalty
  marriageFromFirstTrick: false,
  fourNinesPenaltyOrBonus: 'none', // 'none' | '360' | '200' | '100' | '-360'
  darkBidAllowed: false,
  allowDarkMarriage: false,
  talonSwapRequired: true,
  roundTo5ForNonBidder: true,
  customTrumpPoints: undefined
};

/**
 * Create initial game state
 */
export function createGameState(
  id: string,
  players: { id: string; nickname: string }[],
  rules: Partial<RuleSet> = {}
): GameState {
  const finalRules = { ...DEFAULT_RULES, ...rules };
  
  const playerStates: PlayerState[] = players.map(p => ({
    ...p,
    score: 0,
    hand: [],
    tricksWon: 0,
    isOnBarrel: false,
    barrelAttempts: 0,
    bolts: 0,
    penalties: 0,
    marriagePoints: 0
  }));
  
  return {
    id,
    status: 'waiting',
    phase: GamePhase.WAITING,
    players: playerStates,
    dealerIndex: 0,
    currentPlayerIndex: 0,
    bid: 0,
    bidderId: null,
    passCount: 0,
    passedPlayers: [],
    trumpSuit: null,
    trumpDeclaredBy: null,
    tricks: [],
    currentTrick: [],
    talon: [],
    discard: [],
    roundNumber: 1,
    goldenKon: false,
    goldenKonWon: false,
    rules: finalRules,
    logs: [],
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

/**
 * Add a log entry to game state
 */
function addLog(gameState: GameState, entry: Omit<GameLogEntry, 'timestamp'>): void {
  const logEntry: GameLogEntry = {
    ...entry,
    timestamp: Date.now()
  };
  gameState.logs.push(logEntry);
}

/**
 * Get the next player index in bidding, skipping players who have passed
 */
function getNextBiddingPlayerIndex(
  currentIndex: number,
  players: PlayerState[],
  passedPlayers: string[]
): number {
  const numPlayers = players.length;
  // Check up to numPlayers times to find next active player
  for (let i = 1; i <= numPlayers; i++) {
    const nextIndex = (currentIndex + i) % numPlayers;
    const nextPlayerId = players[nextIndex].id;
    if (!passedPlayers.includes(nextPlayerId)) {
      return nextIndex;
    }
  }
  // No active players found - shouldn't happen if logic is correct
  return currentIndex;
}

/**
 * Start a new game round
 */
export function startGame(gameState: GameState): GameState {
  if (gameState.status !== 'waiting') {
    throw new Error('Game already in progress');
  }
  
  const newState = { ...gameState };
  newState.status = 'dealing';
  newState.phase = GamePhase.DEALING;
  
  // Reset round-specific state
  newState.tricks = [];
  newState.currentTrick = [];
  newState.trumpSuit = null;
  newState.trumpDeclaredBy = null;
  newState.bid = 0;
  newState.bidderId = null;
  newState.passCount = 0;
  newState.passedPlayers = [];
  newState.discard = [];
  
  // Create and shuffle deck
    
  const deck = createShuffledDeck();
    
  // Check for Golden Kon (last 3 rounds)
  if (newState.rules.goldenKonFirst3Rounds && newState.roundNumber <= 3) {
    newState.goldenKon = true;
    addLog(newState, {
      playerId: undefined,
      action: 'GOLDEN_KON',
      data: { round: newState.roundNumber },
      description: 'Golden Kon active for this round!'
    });
  } else {
    newState.goldenKon = false;
  }
  
  // Deal cards (7 each for 3 players, 3 to talon)
  const { talon, hands } = dealCards(deck, newState.players.length, 7);
    
  // Update player hands
  newState.players.forEach((player, index) => {
    player.hand = sortHand(hands[index]);
    player.tricksWon = 0;
  });
    
  newState.talon = talon;
  newState.currentPlayerIndex = getNextPlayerIndex(newState.dealerIndex, newState.players.length);
    
  addLog(newState, {
    playerId: undefined,
    action: 'DEAL_CARDS',
    data: { deckSize: deck.length, talon: talon.length },
    description: `Dealt ${hands[0].length} cards to each player`
  });
    
   // Check for redeal condition: only 4 nines at start
   const playerWithFourNines = newState.players.find(player => hasFourNines(player.hand));
      
   if (playerWithFourNines) {
     // Set phase to redeal_request so player can decide
     newState.phase = GamePhase.REDEAL_REQUEST;
     // Allow the player with four nines to decide on redeal
     newState.redealAllowedForPlayerId = playerWithFourNines.id;
     newState.redealCondition = {
       condition: 'four_nines',
       reason: `У игрока ${playerWithFourNines.nickname} четыре девятки`
     };
     
     addLog(newState, {
       playerId: playerWithFourNines.id,
       action: 'REDEAL_REQUEST',
       data: { condition: 'four_nines', reason: `У игрока ${playerWithFourNines.nickname} четыре девятки` },
       description: `Пересдача: У игрока ${playerWithFourNines.nickname} четыре девятки`
     });
     
     console.log(`[GameEngine] Redeal condition detected: four nines at start, setting phase to REDEAL_REQUEST`);
     
     newState.updatedAt = Date.now();
     return newState;
   }
     
   // Check for redeal condition: less than 14 points at start (for ANY player)
   for (const player of newState.players) {
     if (hasLessThan14Points(player.hand)) {
       newState.phase = GamePhase.REDEAL_REQUEST;
       newState.redealAllowedForPlayerId = player.id;
       newState.redealCondition = {
         condition: 'less_than_14_points',
         reason: `У игрока ${player.nickname} менее 14 очков в руке`
       };
       
       addLog(newState, {
         playerId: player.id,
         action: 'REDEAL_REQUEST',
         data: { condition: 'less_than_14_points', reason: `У игрока ${player.nickname} менее 14 очков в руке` },
         description: `Пересдача: У игрока ${player.nickname} менее 14 очков в руке`
       });
       
       console.log(`[GameEngine] Redeal condition detected: less than 14 points at start, setting phase to REDEAL_REQUEST`);
       
       newState.updatedAt = Date.now();
       return newState;
     }
   }
    
  // Check for 4 nines penalty/bonus
  if (newState.rules.fourNinesPenaltyOrBonus !== 'none') {
    const playerWith4Nines = newState.players.find(p => hasFourNines(p.hand));
    if (playerWith4Nines) {
      addLog(newState, {
        playerId: playerWith4Nines.id,
        action: 'FOUR_NINES',
        data: { penalty: newState.rules.fourNinesPenaltyOrBonus },
        description: `Player has 4 nines! (${newState.rules.fourNinesPenaltyOrBonus})`
      });
    }
  }
    
  newState.updatedAt = Date.now();
    
  // Start bidding phase
  newState.phase = GamePhase.BIDDING;
    
  return newState;
}

/**
 * Place a bid during bidding phase
 */
export function placeBid(gameState: GameState, playerId: string, amount: number): GameState {
  if (gameState.phase !== GamePhase.BIDDING) {
    throw new Error('Not in bidding phase');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  if (playerIndex === -1) {
    throw new Error('Player not found');
  }
  
  if (playerIndex !== gameState.currentPlayerIndex) {
    throw new Error('Not your turn to bid');
  }
  
  const player = gameState.players[playerIndex];
  const validation = isValidBid(gameState.bid, amount, gameState.rules.biddingStep, player.score);
  
  if (!validation.valid) {
    throw new Error(`Invalid bid: ${validation.reason}`);
  }
  
  const newState = { ...gameState };
  newState.bid = amount;
  newState.bidderId = playerId;
  newState.passCount = 0; // Reset pass count when someone bids
  
  addLog(newState, {
    playerId,
    action: 'BID',
    data: { amount },
    description: `Player ${player.nickname} bid ${amount}`
  });
  
  // Check if bidding is complete (all other players passed)
  const passedCount = newState.passedPlayers.length;
  if (passedCount >= newState.players.length - 1 && newState.bid > 0) {
    // Bidding complete - move to talon phase
    newState.phase = GamePhase.TALON_OPEN;
    
    // Set current player to the winner (bidder)
    const bidderIndex = newState.players.findIndex(p => p.id === newState.bidderId);
    if (bidderIndex !== -1) {
      newState.currentPlayerIndex = bidderIndex;
    }
    
    console.log(`[GameEngine] Bidding complete! Bidder: ${newState.bidderId}, phase: ${newState.phase}, currentPlayer: ${newState.currentPlayerIndex}`);
    
    addLog(newState, {
      playerId: newState.bidderId!,
      action: 'BIDDING_COMPLETE',
      data: { bid: newState.bid, bidderId: newState.bidderId },
      description: `Bidding complete! ${newState.players.find(p => p.id === newState.bidderId)?.nickname} won with bid ${newState.bid}`
    });
    
    newState.updatedAt = Date.now();
    return newState;
  }
  
  // Move to next player (skipping those who passed)
  newState.currentPlayerIndex = getNextBiddingPlayerIndex(playerIndex, newState.players, newState.passedPlayers);
  newState.updatedAt = Date.now();
  
  return newState;
}

/**
 * Pass during bidding phase
 */
export function passBid(gameState: GameState, playerId: string): GameState {
  if (gameState.phase !== GamePhase.BIDDING) {
    throw new Error('Not in bidding phase');
  }
  
  // Cannot pass on first bid (when bid === 0) - must make a bid
  if (gameState.bid === 0) {
    throw new Error('Cannot pass on first bid - must make a bid of at least 100');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  if (playerIndex === -1) {
    throw new Error('Player not found');
  }
  
  if (playerIndex !== gameState.currentPlayerIndex) {
    throw new Error('Not your turn to pass');
  }
  
  // Check if player already passed
  if (gameState.passedPlayers.includes(playerId)) {
    throw new Error('Player already passed in this bidding round');
  }
  
  const newState = { ...gameState };
  const player = newState.players[playerIndex];
  
  addLog(newState, {
    playerId,
    action: 'PASS',
    data: {},
    description: `Player ${player.nickname} passed`
  });
  
  // Add player to passed players list
  newState.passedPlayers.push(playerId);
  
  // Increment pass count
  newState.passCount = (newState.passCount || 0) + 1;
  
  // Check if bidding is complete (all other players passed)
  if (newState.passCount >= newState.players.length - 1 && newState.bid > 0) {
    // Bidding complete - move to talon phase
    newState.phase = GamePhase.TALON_OPEN;
    
    // Set current player to the winner (bidder)
    const bidderIndex = newState.players.findIndex(p => p.id === newState.bidderId);
    if (bidderIndex !== -1) {
      newState.currentPlayerIndex = bidderIndex;
    }
    
    console.log(`[GameEngine] Bidding complete! Bidder: ${newState.bidderId}, phase: ${newState.phase}, currentPlayer: ${newState.currentPlayerIndex}`);
    
    addLog(newState, {
      playerId: newState.bidderId,
      action: 'BIDDING_COMPLETE',
      data: { bid: newState.bid, bidderId: newState.bidderId },
      description: `Bidding complete! ${newState.players.find(p => p.id === newState.bidderId)?.nickname} won with bid ${newState.bid}`
    });
    
    newState.updatedAt = Date.now();
    return newState;
  }
  
  // Move to next player (skipping those who passed)
  newState.currentPlayerIndex = getNextBiddingPlayerIndex(playerIndex, newState.players, newState.passedPlayers);
  newState.updatedAt = Date.now();
  
  return newState;
}

/**
 * Take the talon (winning bidder)
 */
export function takeTalon(gameState: GameState, playerId: string): GameState {
  if (gameState.phase !== GamePhase.TALON_OPEN) {
    throw new Error('Not in talon open phase');
  }
  
  if (playerId !== gameState.bidderId) {
    throw new Error('Only the bidder can take the talon');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  const player = gameState.players[playerIndex];
  
  const newState = { ...gameState };
  
  // Save original talon for redeal check BEFORE adding to hand
  const originalTalon = [...newState.talon];
  
  // Add talon cards to player's hand
  player.hand = sortHand([...player.hand, ...newState.talon]);
  newState.talon = [];
  
  addLog(newState, {
    playerId,
    action: 'TAKE_TALON',
    data: { cards: originalTalon.length },
    description: `Player ${player.nickname} took the talon`
  });
  
  // Check for redeal condition: <5 points in talon
  const talonRedealCondition = checkTalonRedealCondition(newState, originalTalon);
  
  if (talonRedealCondition) {
    // Set phase to redeal_request so player can decide
    newState.phase = GamePhase.REDEAL_REQUEST;
    // Allow the bidder to decide on redeal (they are the only one who saw the talon)
    newState.redealAllowedForPlayerId = talonRedealCondition.playerId;
    newState.redealCondition = {
      condition: talonRedealCondition.condition,
      reason: talonRedealCondition.reason
    };
    
    addLog(newState, {
      playerId: talonRedealCondition.playerId,
      action: 'REDEAL_REQUEST',
      data: { condition: talonRedealCondition.condition, reason: talonRedealCondition.reason },
      description: `Пересдача: ${talonRedealCondition.reason}`
    });
    
    console.log(`[GameEngine] Redeal condition detected: ${talonRedealCondition.reason}, setting phase to REDEAL_REQUEST`);
    
    newState.updatedAt = Date.now();
    return newState;
  }
  
  newState.phase = GamePhase.GIVE_CARDS;
  newState.updatedAt = Date.now();
  
  return newState;
}

/**
 * Give cards to opponents after taking talon
 */
export function giveCards(
  gameState: GameState,
  playerId: string,
  cards: any[],
  targetPlayerIds: string[]
): GameState {
  if (gameState.phase !== GamePhase.GIVE_CARDS) {
    throw new Error('Not in give cards phase');
  }
  
  if (playerId !== gameState.bidderId) {
    throw new Error('Only the bidder can give cards');
  }
  
  if (cards.length !== targetPlayerIds.length) {
    throw new Error('Number of cards must match number of target players');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  const player = gameState.players[playerIndex];
  
  // Validate cards are in hand
  for (const card of cards) {
    if (!player.hand.some(c => c.suit === card.suit && c.rank === card.rank)) {
      throw new Error(`Card ${card.rank}${card.suit} not in hand`);
    }
  }
  
  const newState = { ...gameState };
  
  // Remove cards from bidder's hand and give to opponents
  let updatedHand = [...player.hand];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const targetId = targetPlayerIds[i];
    
    // Remove from bidder
    updatedHand = removeCardFromHand(updatedHand, card);
    
    // Add to target player's hand
    const targetIndex = newState.players.findIndex(p => p.id === targetId);
    if (targetIndex !== -1) {
      newState.players[targetIndex].hand = sortHand([...newState.players[targetIndex].hand, card]);
    }
  }
  player.hand = updatedHand;
    
  // Check for redeal conditions after giveCards: four nines or <14 points for ANY player
  const postGiveRedealCondition = checkPostGiveCardsRedealConditions(newState);
  
  if (postGiveRedealCondition) {
    // Set phase to redeal_request so player can decide
    newState.phase = GamePhase.REDEAL_REQUEST;
    // Allow the affected player to decide on redeal
    newState.redealAllowedForPlayerId = postGiveRedealCondition.playerId;
    newState.redealCondition = {
      condition: postGiveRedealCondition.condition,
      reason: postGiveRedealCondition.reason
    };
    
    addLog(newState, {
      playerId: postGiveRedealCondition.playerId,
      action: 'REDEAL_REQUEST',
      data: { condition: postGiveRedealCondition.condition, reason: postGiveRedealCondition.reason },
      description: `Пересдача: ${postGiveRedealCondition.reason}`
    });
    
    console.log(`[GameEngine] Redeal condition detected after giveCards: ${postGiveRedealCondition.reason}, setting phase to REDEAL_REQUEST`);
    
    newState.updatedAt = Date.now();
    return newState;
  }
    
  newState.phase = GamePhase.DECLARE_FINAL_BID;
    
  addLog(newState, {
    playerId,
    action: 'GIVE_CARDS',
    data: { cards, targetPlayerIds },
    description: `Player ${player.nickname} gave ${cards.length} cards to opponents`
  });
    
  newState.updatedAt = Date.now();
  return newState;
}

/**
 * Declare final bid
 */
export function declareFinalBid(gameState: GameState, playerId: string, amount: number): GameState {
  if (gameState.phase !== GamePhase.DECLARE_FINAL_BID) {
    throw new Error('Not in declare final bid phase');
  }
  
  if (playerId !== gameState.bidderId) {
    throw new Error('Only the bidder can declare final bid');
  }
  
  if (amount < gameState.bid) {
    throw new Error('Final bid must be at least the bidding amount');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  const player = gameState.players[playerIndex];
  
  const newState = { ...gameState };
  newState.bid = amount;
  newState.phase = GamePhase.TRICK_PLAYING;
  
  addLog(newState, {
    playerId,
    action: 'DECLARE_FINAL_BID',
    data: { amount },
    description: `Player ${player.nickname} declared final bid: ${amount}`
  });
  
  newState.updatedAt = Date.now();
  return newState;
}

/**
 * Check if player can automatically declare marriage when playing K or Q
 * Conditions: not first trick in round, is first in current trick, has marriage in hand for played card's suit
 */
function canAutoDeclareMarriage(
  player: PlayerState,
  cardPlayed: any,
  tricksPlayed: number,
  isFirstInTrick: boolean
): { canDeclare: boolean; suit?: Suit } {
  // Only K or Q can trigger auto marriage
  if (cardPlayed.rank !== 'K' && cardPlayed.rank !== 'Q') {
    return { canDeclare: false };
  }
  
  // Not the first trick in the round
  if (tricksPlayed === 0) {
    return { canDeclare: false };
  }
  
  // Must be first player in current trick
  if (!isFirstInTrick) {
    return { canDeclare: false };
  }
  
  // Player already has marriageSuit set means marriage was already declared
  if (player.marriageSuit) {
    return { canDeclare: false };
  }
  
  // Check if player has a marriage in hand for the suit of the card played
  const playedSuit = cardPlayed.suit;
  if (hasMarriage(player.hand, playedSuit)) {
    return { canDeclare: true, suit: playedSuit };
  }
  
  return { canDeclare: false };
}

/**
 * Automatically declare marriage for a player
 */
function autoDeclareMarriage(newState: GameState, playerIndex: number, suit: Suit): void {
  const player = newState.players[playerIndex];
  
  // Calculate marriage points
  const points = getMarriagePoints(suit);
  
  // Add points to player's marriage points
  player.marriagePoints += points;
  // Store the suit of the marriage
  player.marriageSuit = suit;
  
  // Declare this suit as new trump (replaces previous trump)
  newState.trumpSuit = suit;
  // Track who declared the trump
  newState.trumpDeclaredBy = player.id;
  
  addLog(newState, {
    playerId: player.id,
    action: 'MARRIAGE_DECLARED',
    data: { suit, points, trumpSuit: newState.trumpSuit, trumpDeclaredBy: newState.trumpDeclaredBy, auto: true },
    description: `Player ${player.nickname} automatically declared marriage in ${suit} (${points} points). Trump is now ${newState.trumpSuit}`
  });
}

/**
 * Play a card in the current trick
 */
export function playCard(gameState: GameState, playerId: string, card: any): GameState {
  if (gameState.phase !== GamePhase.TRICK_PLAYING) {
    throw new Error('Not in trick playing phase');
  }
  
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  if (playerIndex === -1) {
    throw new Error('Player not found');
  }
  
  if (playerIndex !== gameState.currentPlayerIndex) {
    throw new Error('Not your turn to play');
  }
  
  const player = gameState.players[playerIndex];
  
  // Validate card can be played
  const validation = canPlayCard(card, player.hand, gameState.currentTrick, gameState.trumpSuit);
  if (!validation.valid) {
    throw new Error(`Invalid play: ${validation.reason}`);
  }
  
  // Check for automatic marriage declaration BEFORE removing card from hand
  // This must be done before the card is removed because we need to check if marriage exists
  const isFirstInTrick = gameState.currentTrick.length === 0;
  const autoMarriageCheck = canAutoDeclareMarriage(player, card, gameState.tricks.length, isFirstInTrick);
  
  const newState = { ...gameState };
  
  // Remove card from player's hand
  player.hand = removeCardFromHand(player.hand, card);
  
  // Add card to current trick
  newState.currentTrick.push({
    card,
    playerId
  });
  
  addLog(newState, {
    playerId,
    action: 'PLAY_CARD',
    data: { card },
    description: `Player ${player.nickname} played ${card.rank}${card.suit}`
  });
  
  // Apply automatic marriage declaration if conditions are met
  if (autoMarriageCheck.canDeclare && autoMarriageCheck.suit) {
    autoDeclareMarriage(newState, playerIndex, autoMarriageCheck.suit);
  }
  
  // Check if trick is complete (3 cards for 3 players)
  console.log(`[GameEngine] Player ${player.nickname} played ${card.rank}${card.suit}, trick length: ${newState.currentTrick.length}/${newState.players.length}`);
  
  if (newState.currentTrick.length === newState.players.length) {
    console.log(`[GameEngine] Trick complete! Calling finishTrick...`);
    return finishTrick(newState);
  }
  
  // Move to next player
  newState.currentPlayerIndex = getNextPlayerIndex(playerIndex, newState.players.length);
  newState.updatedAt = Date.now();
  
  return newState;
}

/**
 * Finish the current trick and determine winner
 */
function finishTrick(gameState: GameState): GameState {
  const leadSuit = gameState.currentTrick[0].card.suit;
  const winnerId = determineTrickWinner(gameState.currentTrick, gameState.trumpSuit, leadSuit);
  const points = calculateTrickPoints(gameState.currentTrick);
  
  const newState = { ...gameState };
  
  // Check if the lead player (who played first card) declared marriage and played K or Q of that suit
  const leadPlayerId = gameState.currentTrick[0].playerId;
  const leadCard = gameState.currentTrick[0].card;
  const leadPlayerIndex = newState.players.findIndex(p => p.id === leadPlayerId);
  
  let marriageBonusOwnerId: string | undefined;
  let earnedMarriagePoints = 0;
  
  if (leadPlayerIndex !== -1 && 
      newState.players[leadPlayerIndex].marriagePoints > 0 && 
      newState.players[leadPlayerIndex].marriageSuit === leadCard.suit &&
      (leadCard.rank === 'K' || leadCard.rank === 'Q')) {
    // Lead player declared marriage and played first K or Q of that suit
    marriageBonusOwnerId = leadPlayerId;
    earnedMarriagePoints = newState.players[leadPlayerIndex].marriagePoints;
    
    addLog(newState, {
      playerId: leadPlayerId,
      action: 'MARRIAGE_BONUS_EARNED',
      data: { marriagePoints: earnedMarriagePoints },
      description: `${newState.players[leadPlayerIndex].nickname} earned ${earnedMarriagePoints} marriage bonus by playing ${leadCard.rank} of ${leadCard.suit}`
    });
    
    // Обнуляем marriagePoints после использования, чтобы не начислять повторно
    // newState.players[leadPlayerIndex].marriagePoints = 0;
    newState.players[leadPlayerIndex].marriageSuit = undefined;
  }
  
  // Add completed trick to history
  const trick: any = {
    cards: [...gameState.currentTrick],
    winnerId,
    points,
    marriageBonusOwnerId,
    marriagePoints: earnedMarriagePoints
  };
  newState.tricks.push(trick);
  
  // Update winner's trick count
  const winnerIndex = newState.players.findIndex(p => p.id === winnerId);
  newState.players[winnerIndex].tricksWon++;
  
  addLog(newState, {
    playerId: winnerId,
    action: 'FINISH_TRICK',
    data: { trick },
    description: `Trick won by ${newState.players[winnerIndex].nickname} (${points} points)`
  });
  
  // Clear current trick
  newState.currentTrick = [];
  
  // Set next player to trick winner
  newState.currentPlayerIndex = winnerIndex;
  
  console.log(`[GameEngine] Trick finished. Total tricks: ${newState.tricks.length}/8, Winner: ${winnerId}`);
  
  // Check if all tricks are played (8 tricks for 8 cards each after give_cards)
  if (newState.tricks.length === 8) {
    console.log(`[GameEngine] All 8 tricks played! Calling scoreRound...`);
    return scoreRound(newState);
  } else {
    console.log(`[GameEngine] Not all tricks played yet. ${8 - newState.tricks.length} tricks remaining.`);
  }
  
  newState.updatedAt = Date.now();
  return newState;
}

/**
 * Score the completed round with all rules
 */
function scoreRound(gameState: GameState): GameState {
  const newState = { ...gameState };
  newState.phase = GamePhase.SCORING;
    
  // Calculate points for each player
  const playerPoints = new Map<string, number>();
    
  for (const player of newState.players) {
    let totalPoints = 0;
        
    // Sum points from all tricks won by this player
    for (const trick of newState.tricks) {
      if (trick.winnerId === player.id) {
        totalPoints += trick.points;
      }
    }
        
    // Round to nearest 5 for non-bidder if rule enabled
    if (newState.rules.roundTo5ForNonBidder && player.id !== newState.bidderId) {
      totalPoints = Math.round(totalPoints / 5) * 5;
    }
        
    // Golden Kon: if active, bidder must get exactly the bid
    if (newState.goldenKon && player.id === newState.bidderId) {
      // Golden Kon rules - stricter scoring
      addLog(newState, {
        playerId: player.id,
        action: 'GOLDEN_KON_SCORING',
        data: { points: totalPoints, bid: newState.bid },
        description: `Golden Kon: ${player.nickname} has ${totalPoints} points vs bid ${newState.bid}`
      });
    }
        
    playerPoints.set(player.id, totalPoints);
  }
  
  // Add marriage bonus to the player who earned it (not to trick winner)
  for (const trick of newState.tricks) {
    if (trick.marriageBonusOwnerId) {
      const currentPoints = playerPoints.get(trick.marriageBonusOwnerId) || 0;
      // Find the player who has this marriage bonus points stored
      const bonusPlayer = newState.players.find(p => p.id === trick.marriageBonusOwnerId);
      if (bonusPlayer && bonusPlayer.marriagePoints > 0) {
        playerPoints.set(trick.marriageBonusOwnerId, currentPoints + bonusPlayer.marriagePoints);
        bonusPlayer.marriagePoints = 0; // Reset after adding
        bonusPlayer.marriageSuit = undefined; // Also reset suit
      }
    }
  }
    
  // Determine if bidder made their bid
  const bidderPoints = playerPoints.get(newState.bidderId!) || 0;
  const bidMade = bidderPoints >= newState.bid;
  const exactBid = bidderPoints === newState.bid; // For some rules
  
  // Golden Kon: check if someone took their bid (if golden kon is active)
  if (newState.goldenKon && bidMade && !newState.goldenKonWon) {
    newState.goldenKonWon = true;
    addLog(newState, {
      playerId: newState.bidderId!,
      action: 'GOLDEN_KON_WON',
      data: { bid: newState.bid, points: bidderPoints },
      description: `Golden Kon won! ${newState.players.find(p => p.id === newState.bidderId)?.nickname} took bid ${newState.bid}`
    });
  }
    
  // Calculate score multiplier for Golden Kon (double points for rounds 1-3)
  const goldenKonMultiplier = newState.goldenKon ? 2 : 1;
  
  // Update scores
  for (const player of newState.players) {
    const points = playerPoints.get(player.id)!;
    
    // Apply Golden Kon multiplier
    const adjustedPoints = points * goldenKonMultiplier;
    const adjustedBid = newState.bid * goldenKonMultiplier;
        
    if (player.id === newState.bidderId) {
      // Bidder scoring
      if (bidMade) {
        // Made the bid - gain the bid amount (with golden kon multiplier)
        player.score += adjustedBid;
                
        // Check for "write-off" (роспись) - if bidder got exactly 0 tricks
        if (newState.tricks.filter(t => t.winnerId === player.id).length === 0) {
          addLog(newState, {
            playerId: player.id,
            action: 'WRITE_OFF',
            data: { score: player.score },
            description: `${player.nickname} wrote off (роспись)! Score reset to 0.`
          });
          player.score = 0; // Reset score to 0
          player.marriagePoints = 0; // Also reset marriage points
        }
      } else {
        // Missed the bid - lose the bid amount (with golden kon multiplier)
        player.score -= adjustedBid;
      }
    } else {
      // Other players: gain their points (with golden kon multiplier)
      player.score += adjustedPoints;
    }
    
    // Handle bolts for ALL players (not just bidder) when they get 0 points
    if (points === 0 && newState.rules.boltAfter3Zeros !== 'none') {
      // For 'any' rule: any 3 zero rounds = penalty (bolts don't reset)
      // For 'consecutive' rule: only 3 consecutive zeros = penalty
      
      player.bolts++;
      addLog(newState, {
        playerId: player.id,
        action: 'BOLT',
        data: { bolts: player.bolts },
        description: `${player.nickname} got a bolt! (${player.bolts} total)`
      });
      
      // Check if penalty should be applied (3 bolts)
      if (player.bolts >= 3) {
        // Apply 120 point penalty
        player.score -= 120;
        
        addLog(newState, {
          playerId: player.id,
          action: 'BOLT_PENALTY',
          data: { penalty: 120, bolts: player.bolts },
          description: `${player.nickname} got 3 bolts! 120 points penalty applied! Total score: ${player.score}`
        });
        
        // Reset bolts after penalty
        player.bolts = 0;
      }
    } else if (newState.rules.boltAfter3Zeros === 'consecutive' && points > 0) {
      // For consecutive rule: reset bolts when points > 0
      // For 'any' rule: bolts accumulate and don't reset
      player.bolts = 0;
    }
        
    // Note: Marriage points are already added to trick.points in finishTrick(),
    // so they are automatically included in playerPoints calculation above.
    // No need to add them separately here.
        
    // Check for barrel (880 points)
    if (player.score >= newState.rules.barrelAt && !player.isOnBarrel) {
      player.isOnBarrel = true;
      player.barrelAttempts++;
      addLog(newState, {
        playerId: player.id,
        action: 'BARREL',
        data: { score: player.score, barrelAttempts: player.barrelAttempts },
        description: `${player.nickname} is now on the barrel at ${player.score} points!`
      });
    }
        
    // Barrel jump rule: must jump by 120+ points
    if (player.isOnBarrel && player.score > newState.rules.barrelAt) {
      const lastScore = player.score - adjustedPoints;
      if (lastScore < newState.rules.barrelAt) {
        // Just got on barrel
        addLog(newState, {
          playerId: player.id,
          action: 'BARREL_JUMP_CHECK',
          data: { score: player.score },
          description: `${player.nickname} on barrel, needs 120+ point jump to get off`
        });
      }
    }
  }
    
  addLog(newState, {
    playerId: undefined,
    action: 'SCORE_ROUND',
    data: { 
      playerPoints: Object.fromEntries(playerPoints), 
      bidMade,
      bid: newState.bid,
      goldenKon: newState.goldenKon
    },
    description: `Round ${newState.roundNumber} scored. Bidder ${bidMade ? 'made' : 'missed'} bid of ${newState.bid}`
  });
    
  // Save replay event
  saveReplayEvent(newState.id, {
    timestamp: Date.now(),
    action: 'ROUND_SCORED',
    data: { round: newState.roundNumber, scores: Object.fromEntries(playerPoints) },
    gameStateSnapshot: { ...newState }
  });
    
  // Check for game over
  const scores = newState.players.map(p => p.score);
  const gameOver = isGameOver(scores, newState.rules.need1005ToWin);
    
  if (gameOver.isOver) {
    newState.status = 'finished';
    newState.phase = GamePhase.ROUND_FINISHED;
            
    const winner = newState.players[gameOver.winnerIndex!];
    addLog(newState, {
      playerId: winner.id,
      action: 'GAME_OVER',
      data: { winner: winner.nickname, score: winner.score },
      description: `Game over! ${winner.nickname} wins with ${winner.score} points!`
    });
  } else {
    // Prepare state for next round
    newState.roundNumber++;
    
    // Golden Kon: if round 3 completed and nobody took their bid, reset all scores
    if (newState.goldenKon && !newState.goldenKonWon && newState.roundNumber === 4) {
      addLog(newState, {
        playerId: undefined,
        action: 'GOLDEN_KON_FAILED',
        data: {},
        description: 'Golden Kon failed! Nobody took their bid. All scores reset to 0.'
      });
      // Reset all player scores to 0
      for (const player of newState.players) {
        player.score = 0;
      }
    }
    
    // Rotate dealer
    newState.dealerIndex = getNextPlayerIndex(newState.dealerIndex, newState.players.length);
    
    // Set status to waiting so startGame can be called
    newState.status = 'waiting';
    
    console.log(`[GameEngine] Starting new round ${newState.roundNumber}, dealer: ${newState.dealerIndex}, status: ${newState.status}`);
    
    // Start the next round - startGame will create a new state copy
    const nextRoundState = startGame(newState);
    
    console.log(`[GameEngine] New round state: phase=${nextRoundState.phase}, status=${nextRoundState.status}, currentPlayer=${nextRoundState.currentPlayerIndex}`);
    
    // Ensure round number and dealer are preserved (startGame creates a copy)
    nextRoundState.roundNumber = newState.roundNumber;
    nextRoundState.dealerIndex = newState.dealerIndex;
    
    return nextRoundState;
  }
    
  newState.updatedAt = Date.now();
  return newState;
}

/**
 * Get all valid actions for a player in current state
 */
export function getValidActions(gameState: GameState, playerId: string): AnyGameAction[] {
  const actions: AnyGameAction[] = [];
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  
  if (playerIndex === -1) return actions;
  
  const player = gameState.players[playerIndex];
  
  switch (gameState.phase) {
    case GamePhase.BIDDING:
      if (playerIndex === gameState.currentPlayerIndex) {
        // Can bid or pass
        const minBid = Math.max(100, gameState.bid + gameState.rules.biddingStep);
        for (let bid = minBid; bid <= 200; bid += gameState.rules.biddingStep) {
          if (player.score > -120 || bid === 100) { // Dark bid rule
            actions.push({ type: 'BID', playerId, timestamp: Date.now(), amount: bid });
          }
        }
        // First player (bid === 0) cannot pass - must make a bid
        if (gameState.bid > 0) {
          actions.push({ type: 'PASS', playerId, timestamp: Date.now() });
        }
      }
      break;
      
    case GamePhase.TRICK_PLAYING:
      if (playerIndex === gameState.currentPlayerIndex) {
        // Can play valid cards
        const validCards = getValidCards(player.hand, gameState.currentTrick, gameState.trumpSuit);
        validCards.forEach(card => {
          actions.push({ type: 'PLAY_CARD', playerId, timestamp: Date.now(), card });
        });
      }
      break;
  }
  
  return actions;
}

// Re-export helper functions
export { hasFourNines, hasLessThan14Points, hasMarriage } from './deck.js';
export { getMarriagePoints, getValidCards } from './trick.js';

/**
 * Save replay event for game replay system
 */
function saveReplayEvent(gameId: string, event: ReplayEvent): void {
  if (!replayEvents.has(gameId)) {
    replayEvents.set(gameId, []);
  }
  replayEvents.get(gameId)!.push(event);
}

/**
 * Get replay events for a game
 */
export function getReplayEvents(gameId: string): ReplayEvent[] {
  return replayEvents.get(gameId) || [];
}

/**
 * Clear replay events (for testing or game cleanup)
 */
export function clearReplayEvents(gameId: string): void {
  replayEvents.delete(gameId);
}

/**
 * Check if player can declare marriage during trick
 */
export function canDeclareMarriageInTrick(
  gameState: GameState,
  playerId: string
): { canDeclare: boolean; suit?: string; reason?: string } {
  const playerIndex = gameState.players.findIndex(p => p.id === playerId);
  if (playerIndex === -1) {
    return { canDeclare: false, reason: 'Player not found' };
  }
    
  const player = gameState.players[playerIndex];
    
  // Check if it's player's turn
  if (gameState.currentPlayerIndex !== playerIndex) {
    return { canDeclare: false, reason: 'Not your turn' };
  }
    
  // Check if in trick playing phase
  if (gameState.phase !== GamePhase.TRICK_PLAYING) {
    return { canDeclare: false, reason: 'Not in trick playing phase' };
  }
    
  // Check marriage from first trick rule
  if (!gameState.rules.marriageFromFirstTrick && player.tricksWon === 0) {
    return { canDeclare: false, reason: 'Cannot declare marriage before winning a trick' };
  }
    
  // Check if player has a marriage in hand
  const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
  let marriageSuit: Suit | undefined;
  
  for (const suit of suits) {
    if (hasMarriage(player.hand, suit)) {
      marriageSuit = suit;
      break;
    }
  }
  
  if (!marriageSuit) {
    return { canDeclare: false, reason: 'No marriage in hand' };
  }
    
  return { canDeclare: true, suit: marriageSuit };
}

/**
 * Declare marriage
 */
export function declareMarriage(
  gameState: GameState,
  playerId: string,
  suit: string
): GameState {
  const newState = { ...gameState };
  const playerIndex = newState.players.findIndex(p => p.id === playerId);
  const player = newState.players[playerIndex];
    
  // Validate marriage
  const validation = canDeclareMarriageInTrick(newState, playerId);
  if (!validation.canDeclare) {
    throw new Error(`Cannot declare marriage: ${validation.reason}`);
  }
    
  // Calculate marriage points (declaring new trump)
  const points = getMarriagePoints(suit as Suit);
  
  // Add points to player's marriage points (not total score)
  player.marriagePoints += points;
  // Store the suit of the marriage to check if K/Q is played first
  player.marriageSuit = suit as Suit;
  
  // Declare this suit as new trump (replaces previous trump)
  newState.trumpSuit = suit as Suit;
  // Track who declared the trump
  newState.trumpDeclaredBy = playerId;
    
  addLog(newState, {
    playerId,
    action: 'MARRIAGE_DECLARED',
    data: { suit, points, trumpSuit: newState.trumpSuit, trumpDeclaredBy: newState.trumpDeclaredBy },
    description: `Player ${player.nickname} declared marriage in ${suit} (${points} points). Trump is now ${newState.trumpSuit}`
  });
    
  newState.updatedAt = Date.now();
  return newState;
}

// ============================================
// Redeal functionality
// ============================================

/**
 * Check conditions that could trigger a redeal request
 * Returns information about which player can request redeal and the reason
 */
export interface RedealCondition {
  playerId: string;
  condition: 'four_nines' | 'less_than_14_points' | 'less_than_5_talon';
  reason: string;
  canRequest: boolean;
}

/**
 * Check if any player has conditions for redeal after initial deal
 */
export function checkInitialRedealConditions(gameState: GameState): RedealCondition | null {
  for (const player of gameState.players) {
    if (hasFourNines(player.hand)) {
      return {
        playerId: player.id,
        condition: 'four_nines',
        reason: `У игрока ${player.nickname} четыре девятки`,
        canRequest: true
      };
    }
    if (hasLessThan14Points(player.hand)) {
      return {
        playerId: player.id,
        condition: 'less_than_14_points',
        reason: `У игрока ${player.nickname} менее 14 очков в руке`,
        canRequest: true
      };
    }
  }
  return null;
}

/**
 * Check if talon has less than 5 points (for takeTalon phase)
 */
export function checkTalonRedealCondition(gameState: GameState, originalTalon: any[]): RedealCondition | null {
  if (hasLessThan5PointsInTalon(originalTalon) && gameState.bidderId) {
    return {
      playerId: gameState.bidderId,
      condition: 'less_than_5_talon',
      reason: `Менее 5 очков в прикупе (${calculateTalonPoints(originalTalon)} очков)`,
      canRequest: true
    };
  }
  return null;
}

/**
 * Check conditions after giveCards (hand may have changed)
 */
export function checkPostGiveCardsRedealConditions(gameState: GameState): RedealCondition | null {
  // Check the bidder (who took talon)
  if (gameState.bidderId) {
    const bidder = gameState.players.find(p => p.id === gameState.bidderId);
    if (bidder) {
      if (hasFourNines(bidder.hand)) {
        return {
          playerId: bidder.id,
          condition: 'four_nines',
          reason: `У игрока ${bidder.nickname} четыре девятки`,
          canRequest: true
        };
      }
      if (hasLessThan14Points(bidder.hand)) {
        return {
          playerId: bidder.id,
          condition: 'less_than_14_points',
          reason: `У игрока ${bidder.nickname} менее 14 очков в руке`,
          canRequest: true
        };
      }
    }
  }
  
  // Also check all other players for four nines or <14 points
  for (const player of gameState.players) {
    if (player.id === gameState.bidderId) continue; // Already checked
    
    if (hasFourNines(player.hand)) {
      return {
        playerId: player.id,
        condition: 'four_nines',
        reason: `У игрока ${player.nickname} четыре девятки`,
        canRequest: true
      };
    }
    if (hasLessThan14Points(player.hand)) {
      return {
        playerId: player.id,
        condition: 'less_than_14_points',
        reason: `У игрока ${player.nickname} менее 14 очков в руке`,
        canRequest: true
      };
    }
  }
  
  return null;
}

/**
 * Redeal cards - reshuffle and redeal
 * Preserves: dealerIndex, roundNumber, currentPlayerIndex (first player)
 */
export function redealCards(gameState: GameState): GameState {
  const newState = { ...gameState };
  
  // Save values that should be preserved
  const savedDealerIndex = newState.dealerIndex;
  const savedRoundNumber = newState.roundNumber;
  const savedCurrentPlayerIndex = newState.currentPlayerIndex;
  
  console.log(`[GameEngine] Redealing cards - preserving: dealer=${savedDealerIndex}, round=${savedRoundNumber}, firstPlayer=${savedCurrentPlayerIndex}`);
  
  // Reset round-specific state
  newState.status = 'dealing';
  newState.phase = GamePhase.DEALING;
  newState.tricks = [];
  newState.currentTrick = [];
  newState.trumpSuit = null;
  newState.trumpDeclaredBy = null;
  newState.bid = 0;
  newState.bidderId = null;
  newState.passCount = 0;
  newState.passedPlayers = [];
  newState.discard = [];
  
  // Create and shuffle new deck
  const deck = createShuffledDeck();
  
  // Check for Golden Kon (last 3 rounds)
  if (newState.rules.goldenKonFirst3Rounds && newState.roundNumber <= 3) {
    newState.goldenKon = true;
  } else {
    newState.goldenKon = false;
  }
  
  // Deal new cards
  const { talon, hands } = dealCards(deck, newState.players.length, 7);
  
  // Update player hands
  newState.players.forEach((player, index) => {
    player.hand = sortHand(hands[index]);
    player.tricksWon = 0;
    // Reset marriage-related state
    player.marriageSuit = undefined;
    player.marriagePoints = 0;
  });
  
  newState.talon = talon;
  
  // Restore preserved values
  newState.dealerIndex = savedDealerIndex;
  newState.roundNumber = savedRoundNumber;
  newState.currentPlayerIndex = savedCurrentPlayerIndex;
  
  // Calculate next player after dealer (same logic as in startGame)
  newState.currentPlayerIndex = getNextPlayerIndex(newState.dealerIndex, newState.players.length);
  
  addLog(newState, {
    playerId: undefined,
    action: 'REDEAL_CARDS',
    data: { 
      preserved: {
        dealerIndex: savedDealerIndex,
        roundNumber: savedRoundNumber,
        firstPlayerIndex: savedCurrentPlayerIndex
      }
    },
    description: `Cards redealt! Round ${savedRoundNumber} continues with same first player`
  });
  
  newState.updatedAt = Date.now();
  newState.phase = GamePhase.BIDDING;
  
  return newState;
}

/**
 * Make a decision about redeal
 * If wantRedeal is true, redeal cards
 * Otherwise, continue to bidding or next phase
 */
export function makeRedealDecision(
  gameState: GameState, 
  playerId: string, 
  wantRedeal: boolean
): GameState {
  if (gameState.phase !== GamePhase.REDEAL_REQUEST) {
    throw new Error('Not in redeal request phase');
  }
  
  // Verify that the player has the right to make this decision
  if (gameState.redealAllowedForPlayerId && playerId !== gameState.redealAllowedForPlayerId) {
    throw new Error('Only the player with redeal permission can make this decision');
  }
  
  const newState = { ...gameState };
  const player = newState.players.find(p => p.id === playerId);
  
  if (!player) {
    throw new Error('Player not found');
  }
  
  // Clear redeal permission after decision is made
  newState.redealAllowedForPlayerId = undefined;
  newState.redealCondition = undefined;
  
  addLog(newState, {
    playerId,
    action: 'REDEAL_DECISION',
    data: { wantRedeal },
    description: wantRedeal 
      ? `Игрок ${player.nickname} запросил пересдачу карт`
      : `Игрок ${player.nickname} оставил карты`
  });
  
  if (wantRedeal) {
    // Perform redeal
    return redealCards(newState);
  }
  
  // Continue to bidding phase
  newState.phase = GamePhase.BIDDING;
  newState.updatedAt = Date.now();
  
  return newState;
}

/**
 * Check if game is in redeal request phase and return the condition info
 */
export function getRedealCondition(gameState: GameState): RedealCondition | null {
  if (gameState.phase !== GamePhase.REDEAL_REQUEST) {
    return null;
  }
  
  // The condition should be stored in the game state or determined from context
  // For now, we return null and let the caller handle the context
  return null;
}
