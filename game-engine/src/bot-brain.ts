import { Card, Suit, Rank, PlayerState, GameState, CardInTrick, MARRIAGE_POINTS } from './types.js';
import { hasSuit, getCardsOfSuit, hasMarriage, sortHand } from './deck.js';
import { getValidCards, determineTrickWinner, getCardStrength } from './trick.js';
import { 
  evaluateHand, 
  evaluateSuit, 
  evaluateMarriages, 
  calculateTalonExpectation,
  calculateOptimalBid,
  getCardsToDiscard,
  HandEvaluation 
} from './HandEvaluator.js';
import { 
  TrickSimulator, 
  createTrickSimulator, 
  greedyEvaluateCard 
} from './TrickSimulator.js';
import { CardTracker, createCardTracker } from './CardTracker.js';

// Card values for scoring
const CARD_VALUES: Record<Rank, number> = {
  '9': 0,
  'J': 0,
  'Q': 0,
  'K': 0,
  '10': 10,
  'A': 11
};

// Card strength for comparison
const RANK_STRENGTH: Record<Rank, number> = {
  '9': 0,
  'J': 1,
  'Q': 2,
  'K': 3,
  '10': 4,
  'A': 5
};

/**
 * BotBrain - main AI controller for the bot
 */
export class BotBrain {
  private gameState: GameState;
  private botId: string;
  
  // Card tracking - legacy
  private remainingCards: Map<Suit, Set<Rank>> = new Map();
  private playedCards: Card[] = [];
  
  // Advanced card tracker with counting
  private cardTracker: CardTracker;
  
  constructor(gameState: GameState, botId: string) {
    this.gameState = gameState;
    this.botId = botId;
    this.initializeCardTracker();
    // Initialize advanced card tracker
    this.cardTracker = createCardTracker(gameState, botId);
  }
  
  /**
   * Initialize card tracking - count all cards that could be in play
   */
  private initializeCardTracker(): void {
    const ranks: Rank[] = ['9', 'J', 'Q', 'K', '10', 'A'];
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const suit of suits) {
      this.remainingCards.set(suit, new Set(ranks));
    }
    
    // Mark cards that are known to be in bot's hand
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (bot) {
      for (const card of bot.hand) {
        this.remainingCards.get(card.suit)?.delete(card.rank);
      }
    }
    
    // Mark cards in talon
    for (const card of this.gameState.talon) {
      this.remainingCards.get(card.suit)?.delete(card.rank);
    }
    
    // Mark cards already played in previous tricks
    for (const trick of this.gameState.tricks) {
      for (const cardInTrick of trick.cards) {
        this.markCardPlayed(cardInTrick.card);
      }
    }
  }
  
  /**
   * Mark a card as played
   */
  private markCardPlayed(card: Card): void {
    this.playedCards.push(card);
    this.remainingCards.get(card.suit)?.delete(card.rank);
  }
  
  /**
   * Get remaining cards count in a suit
   */
  public getRemainingCount(suit: Suit): number {
    return this.remainingCards.get(suit)?.size || 0;
  }
  
  /**
   * Check if a rank is still remaining in a suit
   */
  public isRankRemaining(suit: Suit, rank: Rank): boolean {
    return this.remainingCards.get(suit)?.has(rank) || false;
  }
  
  /**
   * Evaluate hand strength
   * Returns a score representing hand power
   */
  public evaluateHand(hand: Card[]): number {
    let score = 0;
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const card of hand) {
      score += CARD_VALUES[card.rank];
    }
    
    // Add marriage bonuses
    for (const suit of suits) {
      if (hasMarriage(hand, suit)) {
        score += MARRIAGE_POINTS[suit];
      }
    }
    
    // Add bonus for having top cards (A, 10, K, Q) in same suit
    for (const suit of suits) {
      const suitCards = getCardsOfSuit(hand, suit);
      const hasAce = suitCards.some(c => c.rank === 'A');
      const hasTen = suitCards.some(c => c.rank === '10');
      const hasKing = suitCards.some(c => c.rank === 'K');
      const hasQueen = suitCards.some(c => c.rank === 'Q');
      
      // Control bonus: having top cards in a suit
      let controls = 0;
      if (hasAce) controls++;
      if (hasTen) controls++;
      if (hasKing) controls++;
      if (hasQueen) controls++;
      
      if (controls >= 2) {
        score += controls * 5; // Bonus for control
      }
    }
    
    return score;
  }
  
  /**
   * Calculate expected score from talon
   */
  public calculateTalonExpectation(talon: Card[]): number {
    if (talon.length === 0) return 0;
    
    let points = 0;
    for (const card of talon) {
      points += CARD_VALUES[card.rank];
    }
    
    // Add potential marriage if K+Q in talon
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    for (const suit of suits) {
      const talonSuitCards = getCardsOfSuit(talon, suit);
      const hasKing = talonSuitCards.some(c => c.rank === 'K');
      const hasQueen = talonSuitCards.some(c => c.rank === 'Q');
      if (hasKing && hasQueen) {
        points += MARRIAGE_POINTS[suit];
      }
    }
    
    return points;
  }
  
  /**
   * Decide on bidding with detailed analysis
   * Uses advanced HandEvaluator for better decisions
   */
  public decideBid(): { action: 'bid' | 'pass'; amount?: number; reason: string } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { action: 'pass', reason: 'Bot not found' };
    
    const currentBid = this.gameState.bid;
    const playerIndex = this.gameState.players.findIndex(p => p.id === this.botId);
    
    // Check if bot can bid at all (dark bid rule: score <= -120 cannot raise bid)
    // Exception: player can always open with 100 when currentBid === 0
    if (bot.score <= -120 && currentBid > 0) {
      const reason = `Cannot bid with score ${bot.score} <= -120`;
      return { action: 'pass', reason };
    }
    
    // Use advanced hand evaluation
    const evaluation = evaluateHand(bot.hand, this.gameState, playerIndex);
    const expectedScore = evaluation.totalScore;
    const risk = evaluation.risk;
    
    // Calculate maximum safe bid based on score
    const maxScore = bot.score + 120;
    const maxSafeBid = Math.min(200, maxScore);
    
    // Save last decision for logging
    let reason = '';
    
    // If no one has bid yet (currentBid === 0) - player MUST bid, cannot pass!
    // This is a game rule: the first player in bidding round cannot pass
    if (currentBid === 0) {
      // Must make a bid of at least 100
      // Even with weak hand, must open bidding
      reason = `Must open bidding (cannot pass): evalScore=${expectedScore}, marriages=${evaluation.marriageCount}`;
      return { action: 'bid', amount: 100, reason };
    }
    
    // Someone has bid - calculate if we can beat it
    const bidToBeat = currentBid + this.gameState.rules.biddingStep;
    
    // Adjust expected score by risk factor
    const adjustedScore = expectedScore * (1 - risk / 200);
    
    // HARD LIMIT: If risk is too high (>30%), don't bid higher
    if (risk > 30) {
      reason = `Risk too high (${risk}% > 30%): passing to avoid overbidding`;
      return { action: 'pass', reason };
    }
    
    // Check if we can realistically meet the bid
    if (adjustedScore >= bidToBeat - 10) {
      // We can likely meet this bid
      if (bidToBeat <= maxSafeBid) {
        reason = `Can likely meet bid: eval=${expectedScore}, adj=${Math.round(adjustedScore)}, bidToBeat=${bidToBeat}, maxSafe=${maxSafeBid}, risk=${risk}%`;
        return { action: 'bid', amount: Math.min(bidToBeat, 200), reason };
      } else {
        // Bid is higher than safe but we might make it
        if (adjustedScore >= bidToBeat + 10) {
          reason = `Risky but doable: eval=${Math.round(adjustedScore)}, bid=${bidToBeat}, risk=${risk}%`;
          return { action: 'bid', amount: Math.min(bidToBeat, 200), reason };
        }
        reason = `Bid too risky: eval=${Math.round(adjustedScore)}, bid=${bidToBeat}, maxSafe=${maxSafeBid}, risk=${risk}%`;
        return { action: 'pass', reason };
      }
    }
    
    // Can't meet the bid - pass
    reason = `Cannot meet bid: eval=${Math.round(adjustedScore)}, need=${bidToBeat}, risk=${risk}%`;
    return { action: 'pass', reason };
  }
  
  /**
   * Decide which cards to give to opponents
   * Uses advanced HandEvaluator for better discard decisions
   */
  public decideGiveCards(): { cards: Card[]; targetPlayerIds: string[] } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { cards: [], targetPlayerIds: [] };
    
    // Use advanced evaluation to determine which cards to discard
    const cardsToDiscard = getCardsToDiscard(bot.hand, this.gameState.trumpSuit);
    
    // Give first 2 cards (one to each opponent)
    const cardsToGive = cardsToDiscard.slice(0, 2);
    
    const targetPlayerIds = this.gameState.players
      .filter(p => p.id !== this.botId)
      .map(p => p.id);
    
    return { cards: cardsToGive, targetPlayerIds };
  }
  
  /**
   * Legacy method - kept for compatibility
   * @deprecated Use getCardsToDiscard from HandEvaluator instead
   */
  private getCardUselessness(card: Card): number {
    // Keep high cards (A, 10, K, Q) - low uselessness
    if (card.rank === 'A') return 100;
    if (card.rank === '10') return 90;
    if (card.rank === 'K') return 80;
    if (card.rank === 'Q') return 70;
    
    // Discard 9s and Jacks - high uselessness
    if (card.rank === '9') return 10;
    if (card.rank === 'J') return 20;
    
    return 50;
  }
  
  /**
   * Decide final bid after seeing talon
   * Uses advanced HandEvaluator for better decisions
   */
  public decideFinalBid(): number {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return this.gameState.bid;
    
    const playerIndex = this.gameState.players.findIndex(p => p.id === this.botId);
    const evaluation = evaluateHand(bot.hand, this.gameState, playerIndex);
    const currentBid = this.gameState.bid;
    
    // Calculate optimal bid using the advanced evaluator
    const optimalBid = calculateOptimalBid(evaluation, bot.score);
    
    // Increase bid if hand is significantly stronger than current bid
    if (evaluation.totalScore >= currentBid + 30) {
      return Math.min(Math.max(optimalBid, currentBid + 10), 200);
    }
    
    // If risk is low and we have good marriage potential, consider raising
    if (evaluation.risk < 30 && evaluation.marriageCount > 0) {
      return Math.min(currentBid + 10, 200);
    }
    
    return currentBid;
  }
  
  /**
   * Main decision making for playing a card - FIXED VERSION
   * Uses Monte Carlo simulation for better decisions
   */
  public decidePlayCard(useMonteCarlo: boolean = false): Card | null {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return null;

    let validCards = getValidCards(bot.hand, this.gameState.currentTrick, this.gameState.trumpSuit);
    if (validCards.length === 0) return null;

    const isLeading = this.gameState.currentTrick.length === 0;
    const hasTakenAnyTrick = bot.tricksWon > 0;

    // Update tracking
    for (const entry of this.gameState.currentTrick) {
      this.markCardPlayed(entry.card);
    }

    // Use Monte Carlo simulation if requested (more accurate but slower)
    if (useMonteCarlo && validCards.length > 1 && !isLeading) {
      try {
        const simulator = createTrickSimulator(this.gameState, this.botId, 100);
        return simulator.getBestCard(validCards);
      } catch (e) {
        console.log(`[Bot] Monte Carlo failed, falling back to greedy: ${e}`);
      }
    }

    // Use greedy evaluation as fallback
    if (validCards.length > 1 && !isLeading) {
      const scoredCards = validCards.map(card => ({
        card,
        score: greedyEvaluateCard(card, this.gameState, this.botId)
      }));
      scoredCards.sort((a, b) => b.score - a.score);
      console.log(`[Bot Strategy] Greedy evaluation: ${scoredCards.map(s => `${s.card.rank}${s.card.suit}=${s.score}`).join(', ')}`);
      return scoredCards[0].card;
    }

    // ====================== ОСНОВНАЯ ЛОГИКА ======================
    if (isLeading) {
      return this.decideLeadCard(validCards);
    } else {
      return this.decideFollowSuit(validCards);
    }
  }

  /**
   * Логика первого хода (we are leading)
   */
  private decideLeadCard(validCards: Card[]): Card {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return validCards[0];

    // === 1. Lead Ace ===
    const ace = this.tryLeadAce(validCards);
    if (ace) {
      console.log(`[Bot Strategy] Leading with Ace: ${ace.rank}${ace.suit}`);
      return ace;
    }

    // === 2. MARRIAGE ===
    // If we've already taken a trick, try to declare marriage
    if (bot.tricksWon > 0) {
      const marriageCard = this.tryDeclareMarriage(validCards);
      if (marriageCard) {
        console.log(`[Bot Strategy] Declaring marriage with: ${marriageCard.rank}${marriageCard.suit}`);
        return marriageCard;
      }
    }

    // === 3. Power Suit (A+10) ===
    const powerCard = this.tryPlayPowerSuit(validCards);
    if (powerCard) {
      console.log(`[Bot Strategy] Playing Power Suit: ${powerCard.rank}${powerCard.suit}`);
      return powerCard;
    }

    // Fallback: play highest card
    return this.getHighestCard(validCards);
  }

  /**
   * Логика ответа, когда мы НЕ ведём ход
   * УЛУЧШЕНО: использует CardTracker для подсчёта карт
   */
  private decideFollowSuit(validCards: Card[]): Card {
    const leadCard = this.gameState.currentTrick[0].card;
    const leadSuit = leadCard.suit;
    const suitCards = getCardsOfSuit(validCards, leadSuit);
    const trumpSuit = this.gameState.trumpSuit;

    // Нет нужной масти → сбрасываем или козырим
    if (suitCards.length === 0) {
      return this.decideDumpOrTrump(validCards);
    }

    // === ИСПОЛЬЗУЕМ CARD TRACKER ДЛЯ ПРИНЯТИЯ РЕШЕНИЙ ===
    // Получаем анализ масти
    const suitAnalysis = this.cardTracker.analyzeSuit(leadSuit);
    const highestRemaining = suitAnalysis.highestRankRemaining;
    
    // Логируем информацию о картах
    console.log(`[Card Tracker] ${leadSuit}: played=${suitAnalysis.cardsPlayed.map(c => c.rank).join(',')}, remaining=${suitAnalysis.cardsRemaining.map(c => c.rank).join(',')}, highest=${highestRemaining}`);

    // Проверяем: если высокая карта уже вышла - можно играть смелее
    if (highestRemaining && RANK_STRENGTH[highestRemaining] <= RANK_STRENGTH['J']) {
      console.log(`[Bot Strategy] High cards exhausted in ${leadSuit}, playing more aggressively`);
    }

    // Проверим: есть ли на столе карта старше чем та, которую мы хотим побить
    const alreadyPlayedInSuit = this.gameState.currentTrick
      .filter(c => c.card.suit === leadSuit)
      .map(c => c.card);
    
    const highestPlayedInSuit = alreadyPlayedInSuit.length > 0 
      ? [...alreadyPlayedInSuit].sort((a, b) => RANK_STRENGTH[b.rank] - RANK_STRENGTH[a.rank])[0]
      : null;
    
    // Если на столе уже есть A - не пытаемся брать (все равно проиграем)
    if (highestPlayedInSuit && highestPlayedInSuit.rank === 'A') {
      console.log(`[Bot Strategy] A already on table in ${leadSuit}, dumping small card`);
      return this.getLowestCard(suitCards);
    }
    
    // Если на столе уже есть 10 - A ещё может выиграть, но 10 уже нет
    // (это уже учтено в canWinTrickWith через CardTracker)

    // Используем cardTracker для проверки - можем ли мы выиграть с этой картой?
    const currentWinnerCard = this.getCurrentWinningCardInTrick();
    const canBeatCurrentWinner = suitCards.some(c => 
      getCardStrength(c, trumpSuit) > getCardStrength(currentWinnerCard, trumpSuit)
    );

    const hasPowerSuitHere = suitCards.some(c => c.rank === 'A') && 
                            suitCards.some(c => c.rank === '10');

    // === АГРЕССИВНО ЗАБИРАЕМ, только если УВЕРЕНЫ что выиграем ===
    if (canBeatCurrentWinner) {
      const currentWinnerStrength = getCardStrength(currentWinnerCard, trumpSuit);
      const ourBestCard = this.getHighestCard(suitCards);
      const ourBestStrength = getCardStrength(ourBestCard, trumpSuit);
      const strengthMargin = ourBestStrength - currentWinnerStrength;
      
      // Используем cardTracker: проверяем есть ли ещё более высокие карты в масти
      const canWinWithBest = this.cardTracker.canWinTrickWith(ourBestCard, trumpSuit);
      
      if (canWinWithBest && (strengthMargin >= 10 || hasPowerSuitHere || this.calculateTrickValue(this.gameState.currentTrick) >= 20)) {
        console.log(`[Bot Strategy] Confident win with ${ourBestCard.rank}${ourBestCard.suit}, taking trick`);
        return this.getHighestCard(suitCards);   // забираем
      }
    }

    // === НЕ МОЖЕМ ИЛИ НЕ ВЫГОДНО ЗАБИРАТЬ → СБРАСЫВАЕМ САМУЮ МЕЛКУЮ ===
    return this.getLowestCard(suitCards);
  }

  /**
   * Решение: сбросить или пойти козырем (когда нет масти)
   */
  private decideDumpOrTrump(validCards: Card[]): Card {
    const trumpSuit = this.gameState.trumpSuit;
    
    if (!trumpSuit) {
      // Нет козыря - сбрасываем самую слабую
      return this.getLowestCard(validCards);
    }

    const trumps = getCardsOfSuit(validCards, trumpSuit);
    
    if (trumps.length > 0) {
      const trickValue = this.calculateTrickValue(this.gameState.currentTrick);
      // Идём козырем если взятка ценная
      if (trickValue >= 30) {
        return this.getLowestCard(trumps);
      }
    }
    
    // Сбрасываем самую слабую карту
    return this.getLowestCard(validCards);
  }

  /**
   * Получить текущую выигрывающую карту в взятке
   */
  private getCurrentWinningCardInTrick(): Card {
    const currentTrick = this.gameState.currentTrick;
    if (currentTrick.length === 0) {
      throw new Error('No cards in trick');
    }
    
    const leadSuit = currentTrick[0].card.suit;
    const winnerId = determineTrickWinner(
      currentTrick, 
      this.gameState.trumpSuit, 
      leadSuit
    );
    
    const winnerEntry = currentTrick.find(c => c.playerId === winnerId);
    if (!winnerEntry) {
      throw new Error('Winner not found');
    }
    
    return winnerEntry.card;
  }

  /**
   * Получить самую сильную карту из списка
   */
  private getHighestCard(cards: Card[]): Card {
    if (cards.length === 0) throw new Error('No cards provided');
    return [...cards].sort((a, b) => RANK_STRENGTH[b.rank] - RANK_STRENGTH[a.rank])[0];
  }

  /**
   * Получить самую слабую карту из списка
   */
  private getLowestCard(cards: Card[]): Card {
    if (cards.length === 0) throw new Error('No cards provided');
    return [...cards].sort((a, b) => RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank])[0];
  }
  
  /**
   * Calculate current trick value with strategic bonuses
   */
  private calculateTrickValue(cards: CardInTrick[]): number {
    if (cards.length === 0) return 0;

    let value = 0;

    for (const entry of cards) {
      const card = entry.card;
      value += this.getCardPoints(card);
    }

    // Bonus for important cards (A or 10)
    const hasAceOrTen = cards.some(e => e.card.rank === 'A' || e.card.rank === '10');
    if (hasAceOrTen) value += 8;

    // If trump already played - trump tricks are much more valuable
    const hasTrump = cards.some(e => e.card.suit === this.gameState.trumpSuit);
    if (hasTrump) value += 12;

    // If this could be the last trick in the suit (via tracker)
    const leadSuit = cards[0].card.suit;
    const remainingInSuit = this.getRemainingCardsInSuit(leadSuit);
    if (remainingInSuit <= 2) value += 10; // End of suit - very important

    return value;
  }

  /**
   * Get card points for scoring
   */
  private getCardPoints(card: Card): number {
    switch (card.rank) {
      case 'A': return 11;
      case '10': return 10;
      case 'K': return 4;
      case 'Q': return 3;
      case 'J': return 2;
      default: return 0;
    }
  }

  /**
   * Get remaining cards count in a suit
   */
  private getRemainingCardsInSuit(suit: Suit): number {
    return this.remainingCards.get(suit)?.size || 0;
  }

  /**
   * Check if we have a marriage that can be declared
   */
  private hasUndeclaredMarriage(suit: Suit): boolean {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return false;
    return hasMarriage(bot.hand, suit);
  }

  /**
   * Simple mini-simulation: "What happens if I play this card?"
   */
  private simulateCardPlay(cardToPlay: Card, validCards: Card[]): number {
    const simulatedTrick = [...this.gameState.currentTrick, {
      playerId: this.botId,
      card: cardToPlay
    }];

    const leadSuit = simulatedTrick[0].card.suit;
    const winnerId = determineTrickWinner(simulatedTrick, this.gameState.trumpSuit, leadSuit);
    const willWinTrick = winnerId === this.botId;

    let score = this.calculateTrickValue(simulatedTrick);

    if (willWinTrick) {
      score += 25; // Big bonus for taking the trick
    } else {
      // Penalty for losing control
      if (cardToPlay.rank === 'A' || cardToPlay.rank === '10') {
        score -= 15;
      }
    }

    // Bonus for marriage declaration after this card
    if (this.willAllowMarriageDeclarationAfterThis(cardToPlay)) {
      score += 40;
    }

    return score;
  }

  /**
   * Check if this card allows marriage declaration after playing
   */
  private willAllowMarriageDeclarationAfterThis(card: Card): boolean {
    if (card.rank !== 'Q' && card.rank !== 'K') return false;
    const suit = card.suit;
    return this.hasUndeclaredMarriage(suit);
  }

  /**
   * Try to declare marriage - returns the Q or K card to play
   */
  private tryDeclareMarriage(validCards: Card[]): Card | null {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return null;

    // Check if we've won at least one trick
    if (bot.tricksWon === 0) return null;

    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];

    for (const suit of suits) {
      if (hasMarriage(bot.hand, suit)) {
        // Strategy: if all Aces in this suit are already played, we can safely declare
        const aceRemaining = this.isRankRemaining(suit, 'A');
        
        // If no Ace remaining OR we have control (Ace/10), declare marriage
        const suitCards = getCardsOfSuit(bot.hand, suit);
        const hasAce = suitCards.some(c => c.rank === 'A');
        const hasTen = suitCards.some(c => c.rank === '10');

        if (!aceRemaining || hasAce || hasTen) {
          // Find Q or K of this suit in valid cards
          const queenCard = validCards.find(c => c.suit === suit && c.rank === 'Q');
          const kingCard = validCards.find(c => c.suit === suit && c.rank === 'K');
          
          // Prefer to play Queen first (lower value card)
          if (queenCard) return queenCard;
          if (kingCard) return kingCard;
        }
      }
    }

    return null;
  }

  /**
   * Try to play Power Suit (A+10 in same suit)
   */
  private tryPlayPowerSuit(validCards: Card[]): Card | null {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return null;

    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];

    for (const suit of suits) {
      const suitCards = getCardsOfSuit(validCards, suit);
      const hasAce = suitCards.some(c => c.rank === 'A');
      const hasTen = suitCards.some(c => c.rank === '10');

      if (hasAce && hasTen) {
        // Play Ace first to control
        const ace = suitCards.find(c => c.rank === 'A');
        return ace!;
      }
    }

    return null;
  }

  /**
   * Try to lead with Ace
   */
  private tryLeadAce(validCards: Card[]): Card | null {
    const ace = validCards.find(c => c.rank === 'A');
    return ace || null;
  }
  
  /**
   * Check if we should declare marriage
   */
  public shouldDeclareMarriage(): { should: boolean; suit?: Suit } {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return { should: false };
    
    // Need to have won at least one trick
    if (bot.tricksWon === 0) return { should: false };
    
    // Check if in trick playing phase and it's our turn
    if (this.gameState.currentPlayerIndex !== 
        this.gameState.players.findIndex(p => p.id === this.botId)) {
      return { should: false };
    }
    
    // Find marriages in hand
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    
    for (const suit of suits) {
      if (hasMarriage(bot.hand, suit)) {
        // Check if we have control in this suit
        const suitCards = getCardsOfSuit(bot.hand, suit);
        const hasAce = suitCards.some(c => c.rank === 'A');
        const hasTen = suitCards.some(c => c.rank === '10');
        
        // Declare if we have A or 10 in the suit (control)
        if (hasAce || hasTen) {
          return { should: true, suit };
        }
      }
    }
    
    return { should: false };
  }
  
  /**
   * Get detailed strategy description for logging
   */
  public getStrategyDescription(action: string): string {
    const bot = this.gameState.players.find(p => p.id === this.botId);
    if (!bot) return '';
    
    const handStrength = this.evaluateHand(bot.hand);
    const talonExpectation = this.calculateTalonExpectation(this.gameState.talon);
    const validCards = getValidCards(bot.hand, this.gameState.currentTrick, this.gameState.trumpSuit);
    
    switch (action) {
      case 'bid': {
        const maxSafeBid = Math.min(200, bot.score + 120);
        return `Hand strength: ${handStrength}, Talon expected: ${talonExpectation}, ` +
               `Total expected: ${handStrength + talonExpectation}, Max safe bid: ${maxSafeBid}`;
      }
      case 'play': {
        const isFirst = this.gameState.currentTrick.length === 0;
        let desc = `Valid cards: ${validCards.length}, First in trick: ${isFirst}`;
        
        // Add marriage info
        const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
        const marriages: string[] = [];
        for (const suit of suits) {
          if (hasMarriage(bot.hand, suit)) {
            const hasControl = getCardsOfSuit(bot.hand, suit).some(c => c.rank === 'A' || c.rank === '10');
            marriages.push(`${suit}${hasControl ? '(with control)' : '(no control)'}`);
          }
        }
        if (marriages.length > 0) {
          desc += `, Marriages in hand: ${marriages.join(', ')}`;
        }
        
        return desc;
      }
      case 'give': {
        // Analyze what cards bot is giving away
        const cards = this.decideGiveCards();
        return `Giving: ${cards.cards.map(c => `${c.rank}${c.suit}`).join(', ')}, ` +
               `Targets: ${cards.targetPlayerIds.length}`;
      }
      default:
        return '';
    }
  }
  
/**
 * Get marriage info for logging
 */
public getMarriageInfo(): string {
  const bot = this.gameState.players.find(p => p.id === this.botId);
  if (!bot) return 'Bot not found';
  
  const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
  const marriages: string[] = [];
  
  for (const suit of suits) {
    if (hasMarriage(bot.hand, suit)) {
      const suitCards = getCardsOfSuit(bot.hand, suit);
      const hasAce = suitCards.some(c => c.rank === 'A');
      const hasTen = suitCards.some(c => c.rank === '10');
      const controlStatus = hasAce ? 'has Ace' : hasTen ? 'has 10' : 'no control';
      marriages.push(`${suit} (${controlStatus})`);
    }
  }
  
  if (marriages.length === 0) {
    return 'No marriages';
  }
  
  return marriages.join(', ');
}

/**
 * Decide whether to request a redeal
 * Bot ALWAYS requests redeal when conditions are met
 * 
 * @param hand - The player's hand cards
 * @param talon - The talon cards (optional)
 * @param condition - The condition that allows redeal ('four_nines', 'less_than_14_points', 'less_than_5_talon')
 * @returns true if bot wants to redeal, false otherwise
 */
public shouldRedeal(
  hand: Card[], 
  talon?: Card[], 
  condition?: string
): boolean {
  // Bot ALWAYS chooses to redeal when conditions are met
  console.log(`[Bot ${this.botId}] Redeal decision: condition=${condition}, ALWAYS choosing redeal`);
  return true;
}
}

/**
 * Factory function to create BotBrain
 */
export function createBotBrain(gameState: GameState, botId: string): BotBrain {
  return new BotBrain(gameState, botId);
}