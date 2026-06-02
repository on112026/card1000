import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { io, Socket } from 'socket.io-client'
import { useAuth } from '../hooks/useAuth'

interface GameState {
  id: string
  status: string
  phase: string
  players: {
    id: string
    nickname: string
    score: number
    hand: any[]
    tricksWon: number
    isOnBarrel: boolean
    bolts: number
  }[]
  currentPlayerIndex: number
  bid: number
  bidderId: string | null
  trumpSuit: string | null
  trumpDeclaredBy: string | null
  tricks: any[]
  currentTrick: any[]
  talon: any[]
  roundNumber: number
  logs: any[]
  rules: {
    biddingStep: number
  }
  redealAllowedForPlayerId?: string // ID игрока, который может принять решение о пересдаче
  redealCondition?: {
    condition: string
    reason: string
  }
}

// Константы очков за браки
const MARRIAGE_POINTS = {
  hearts: { notrump: 100, trump: 100 },
  diamonds: { notrump: 80, trump: 80 },
  clubs: { notrump: 60, trump: 60 },
  spades: { notrump: 40, trump: 40 }
} as const;

// Функция проверки брака
const hasMarriage = (hand: any[], suit: string): boolean => {
  const suitCards = hand.filter((c: any) => c.suit === suit);
  const hasKing = suitCards.some((c: any) => c.rank === 'K');
  const hasQueen = suitCards.some((c: any) => c.rank === 'Q');
  return hasKing && hasQueen;
};

export default function GameTable() {
  const { gameId } = useParams<{ gameId: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [socket, setSocket] = useState<Socket | null>(null)
  const socketRef = useRef<Socket | null>(null)

  // State for give_cards phase
  const [selectedCards, setSelectedCards] = useState<any[]>([])
  const [selectedTargets, setSelectedTargets] = useState<string[]>([])

  // State for declare_final_bid phase
  const [finalBidAmount, setFinalBidAmount] = useState<number>(0)

  // State for trick end delay
  const [showTrickEndDelay, setShowTrickEndDelay] = useState<boolean>(false)
  const [lastCompletedTrick, setLastCompletedTrick] = useState<any[]>([])
  const previousTricksLengthRef = useRef<number>(0)
  const trickEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // State for score history table (last 10 rounds)
  const [scoreHistory, setScoreHistory] = useState<Array<{
    roundNumber: number
    scores: Record<string, number>
    bolts: Record<string, number>
  }>>([])

  // State for error toast
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // State for redeal notification
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null)

  // Calculate max possible bid based on hand (only marriages + 120)
  const calculateMaxPossibleBid = (hand: any[], trumpSuit: string | null): number => {
    let marriagePoints = 0
    const suits: ('hearts' | 'diamonds' | 'clubs' | 'spades')[] = 
      ['hearts', 'diamonds', 'clubs', 'spades']
    
    for (const suit of suits) {
      if (hasMarriage(hand, suit)) {
        const isTrump = suit === trumpSuit
        marriagePoints += MARRIAGE_POINTS[suit][isTrump ? 'trump' : 'notrump']
      }
    }
    
    return 120 + marriagePoints
  }

  // Generate valid bids
  const generateValidBids = (currentBid: number, maxBid: number): number[] => {
    const bids: number[] = []
    const minBid = Math.max(100, currentBid)
    
    for (let bid = minBid; bid <= maxBid; bid += 5) {
      bids.push(bid)
    }
    
    return bids
  }

  // Get valid bid amounts for UI (based on current bid and max possible)
  const getValidBidAmounts = (): number[] => {
    if (!gameState) return []
    const currentBid = gameState.bid || 0
    const minBid = Math.max(100, currentBid + 5) // Ставка должна быть строго больше текущей
    const maxBid = currentPlayer ? calculateMaxPossibleBid(currentPlayer.hand, gameState.trumpSuit) : 200
    return generateValidBids(minBid, Math.min(maxBid, 300))
  }

  useEffect(() => {
    // Connect to WebSocket
    const newSocket = io('/game', {
      transports: ['websocket'],
      query: { token: localStorage.getItem('token') }
    })

    socketRef.current = newSocket
    setSocket(newSocket)

    // Join game
    newSocket.emit('join_game', {
      gameId,
      playerId: user?.id,
      nickname: user?.nickname
    })

    // Listen for game state updates
    newSocket.on('game_state', (state: GameState) => {
      setGameState(state)
      // Reset selection states when phase changes
      setSelectedCards([])
      setSelectedTargets([])
      setFinalBidAmount(state.bid > 0 ? state.bid : 100)
    })

    // Listen for redeal notifications
    newSocket.on('redeal_notification', (data: {
      playerId: string
      nickname: string
      wantRedeal: boolean
      message: string
      newPhase: string
    }) => {
      console.log('Redeal notification received:', data)
      // Show notification about redeal decision
      setNotificationMessage(data.message)
      // Auto-hide after 5 seconds
      setTimeout(() => {
        setNotificationMessage(null)
      }, 5000)
    })

    newSocket.on('error', (error: any) => {
      console.error('Socket error:', error)
      setErrorMessage(error.message || 'Произошла ошибка')
    })

    return () => {
      newSocket.close()
    }
  }, [gameId, user])

  // Effect to track score history for last 10 rounds
  useEffect(() => {
    if (!gameState) return

    const currentRoundNumber = gameState.roundNumber
    
    // Only update when we have a valid round number
    if (currentRoundNumber > 0) {
      // Calculate current scores for all players (using player.score which contains round scores)
      const currentScores: Record<string, number> = {}
      gameState.players.forEach(player => {
        currentScores[player.id] = player.score
      })

      // Check if we already have an entry for this round
      const hasEntryForRound = scoreHistory.some(entry => entry.roundNumber === currentRoundNumber)
      
      if (!hasEntryForRound) {
        // Calculate current bolts for all players
        const currentBolts: Record<string, number> = {}
        gameState.players.forEach(player => {
          currentBolts[player.id] = player.bolts || 0
        })

        // Add new entry to the beginning of history (newest first)
        const newEntry = {
          roundNumber: currentRoundNumber,
          scores: currentScores,
          bolts: currentBolts
        }

        setScoreHistory(prev => {
          const updated = [newEntry, ...prev]
          // Keep only last 10 entries
          return updated.slice(0, 10)
        })
      }
    }
  }, [gameState?.roundNumber, gameState?.players])

  // Сбрасываем previousTricksLengthRef при смене раунда
  useEffect(() => {
    if (gameState) {
      previousTricksLengthRef.current = gameState.tricks.length;
    }
  }, [gameState?.roundNumber]);

  const handleStartGame = () => {
    if (socket) {
      socket.emit('start_game', { gameId })
    }
  }

  const handlePlaceBid = (amount: number) => {
    if (socket) {
      socket.emit('place_bid', {
        gameId,
        playerId: user?.id,
        amount
      })
    }
  }

  const handlePassBid = () => {
    if (socket) {
      socket.emit('pass_bid', {
        gameId,
        playerId: user?.id
      })
    }
  }

  const handleTakeTalon = () => {
    if (socket) {
      socket.emit('take_talon', {
        gameId,
        playerId: user?.id
      })
    }
  }

  const handleGiveCards = () => {
    if (socket && selectedCards.length > 0 && selectedTargets.length > 0) {
      socket.emit('give_cards', {
        gameId,
        playerId: user?.id,
        cards: selectedCards,
        targetPlayerIds: selectedTargets
      })
    }
  }

  const handleDeclareFinalBid = () => {
    if (socket && finalBidAmount >= (gameState?.bid || 0)) {
      socket.emit('declare_final_bid', {
        gameId,
        playerId: user?.id,
        amount: finalBidAmount
      })
    }
  }

  const handleKeepCurrentBid = () => {
    if (socket && gameState) {
      socket.emit('declare_final_bid', {
        gameId,
        playerId: user?.id,
        amount: gameState.bid
      })
    }
  }

  // Handle redeal decision
  const handleRedealDecision = (wantRedeal: boolean) => {
    if (socket) {
      socket.emit('redeal_decision', {
        gameId,
        playerId: user?.id,
        wantRedeal
      })
    }
  }

  // Play a card
  const handlePlayCard = (card: any) => {
    if (socket && isCurrentPlayer && gameState?.phase === 'trick_playing') {
      socket.emit('play_card', {
        gameId,
        playerId: user?.id,
        card
      })
    }
  }

  // Calculate points from tricks won by a player (includes card points and marriage bonuses)
  const calculateTrickPoints = (playerId: string): number => {
    if (!gameState) return 0
    
    let totalPoints = 0
    for (const trick of gameState.tricks) {
      // Очки за карты получает winnerId
      if (trick.winnerId === playerId) {
        totalPoints += trick.points
      }
      // Бонус за марьяж получает marriageBonusOwnerId
      if (trick.marriageBonusOwnerId === playerId) {
        totalPoints += trick.marriagePoints || 0
      }
    }
    return totalPoints
  }

  // Определение позиции игрока на столе (где он сидит)
  // Возвращает: 'bottom' | 'top-left' | 'top-right'
  const getPlayerSeatPosition = (playerId: string): string => {
    if (!gameState) return 'bottom'
    
    const playerIndex = gameState.players.findIndex(p => p.id === playerId)
    const currentUserIndex = gameState.players.findIndex(p => p.id === user?.id)
    
    // Вычисляем позицию по часовой стрелке относительно текущего пользователя
    // Индекс 0 = текущий пользователь = bottom
    // Индекс 1 = следующий по часовой = top-left
    // Индекс 2 = последний = top-right
    const relativeIndex = (playerIndex - currentUserIndex + gameState.players.length) % gameState.players.length
    
    if (relativeIndex === 0) return 'bottom'      // Текущий пользователь
    if (relativeIndex === 1) return 'top-left'   // Следующий по часовой
    if (relativeIndex === 2) return 'top-right'  // Последний
    
    return 'bottom'
  }

  // Получить карты для каждой позиции на столе (по месту игрока)
  const getCardsBySeat = (): { [key: string]: any } => {
    if (!gameState || gameState.currentTrick.length === 0) return {}
    
    const cardsBySeat: { [key: string]: any } = {}
    gameState.currentTrick.forEach(cardInTrick => {
      const seatPosition = getPlayerSeatPosition(cardInTrick.playerId)
      cardsBySeat[seatPosition] = cardInTrick
    })
    return cardsBySeat
  }

  const toggleCardSelection = (card: any) => {
    setSelectedCards(prev => {
      const isSelected = prev.some(c => c.rank === card.rank && c.suit === card.suit)
      if (isSelected) {
        return prev.filter(c => !(c.rank === card.rank && c.suit === card.suit))
      } else {
        return [...prev, card]
      }
    })
  }

  const toggleTargetSelection = (playerId: string) => {
    setSelectedTargets(prev => {
      if (prev.includes(playerId)) {
        return prev.filter(id => id !== playerId)
      } else {
        return [...prev, playerId]
      }
    })
  }

  // Effect to handle trick end delay
  useEffect(() => {
    if (!gameState) return;

    const currentTricksLength = gameState.tricks.length;
    
    // Check if a trick was just completed (tricks length increased)
    if (currentTricksLength > previousTricksLengthRef.current && currentTricksLength > 0) {
      // Clear any existing timer first
      if (trickEndTimerRef.current) {
        clearTimeout(trickEndTimerRef.current);
        trickEndTimerRef.current = null;
      }
      
      // Immediately hide the delay state
      setShowTrickEndDelay(false);
      setLastCompletedTrick([]);
      
      // Get the last completed trick
      const lastTrick = gameState.tricks[gameState.tricks.length - 1];
      
      // Use setTimeout to ensure state updates are properly sequenced
      setTimeout(() => {
        setLastCompletedTrick(lastTrick.cards || []);
        setShowTrickEndDelay(true);
        
        // Update previous tricks length immediately to prevent re-trigger
        previousTricksLengthRef.current = currentTricksLength;
        
        // Hide delay after 2 seconds using the ref for proper cleanup
        trickEndTimerRef.current = setTimeout(() => {
          setShowTrickEndDelay(false);
          setLastCompletedTrick([]);
          trickEndTimerRef.current = null;
        }, 2000);
      }, 0);
    }
    
    // Cleanup function to clear timer on unmount or before effect re-runs
    return () => {
      if (trickEndTimerRef.current) {
        clearTimeout(trickEndTimerRef.current);
        trickEndTimerRef.current = null;
      }
    };
  }, [gameState?.tricks.length]);

  if (!gameState) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-white text-xl">Loading game...</div>
      </div>
    )
  }

  const currentPlayer = gameState.players.find(p => p.id === user?.id)
  const isCurrentPlayer = gameState.players[gameState.currentPlayerIndex]?.id === user?.id
  const otherPlayers = gameState.players.filter(p => p.id !== user?.id)

  // Get opponent players for display (excluding current player)
  const opponentPlayers = gameState.players.filter(p => p.id !== user?.id)
  // Left top opponent (first opponent)
  const leftTopOpponent = opponentPlayers[0]
  // Right top opponent (second opponent)
  const rightTopOpponent = opponentPlayers[1]
  // Left center opponent (if there's a third player who is not current and not in top spots)
  const leftCenterOpponent = gameState.players.find(p => 
    p.id !== user?.id && p.id !== leftTopOpponent?.id && p.id !== rightTopOpponent?.id
  )

  // Calculate max possible bid for current player
  const maxPossibleBid = currentPlayer && gameState
    ? calculateMaxPossibleBid(currentPlayer.hand, gameState.trumpSuit)
    : 200

  // Generate valid bids for select
  const validBids = gameState
    ? generateValidBids(gameState.bid, Math.min(maxPossibleBid, 300))
    : []

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-950 via-gray-900 to-green-950">
      {/* Error Toast */}
      {errorMessage && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 bg-red-600 text-white px-6 py-4 rounded-lg shadow-2xl flex items-center gap-4 animate-pulse">
          <span className="font-bold">{errorMessage}</span>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-white hover:text-gray-200 font-bold text-xl"
          >
            ✕
          </button>
        </div>
      )}

      {/* Redeal Notification Toast */}
      {notificationMessage && (
        <div className="fixed bottom-20 left-1/2 transform -translate-x-1/2 z-50 bg-yellow-600 text-white px-6 py-4 rounded-lg shadow-2xl animate-pulse">
          <span className="font-bold">{notificationMessage}</span>
        </div>
      )}

      {/* Header */}
      <header className="bg-gray-900/80 backdrop-blur-sm border-b border-gray-700 shadow-lg">
        <div className="container mx-auto px-4 py-3 flex justify-between items-center">
            <h1 className="text-2xl font-bold text-white">Thousand</h1>
            <div className="flex items-center gap-4">
              <span className="text-gray-400 text-sm">Round {gameState.roundNumber}</span>
              <span className="text-gray-400 text-sm">Phase: {gameState.phase}</span>
              {gameState.trumpSuit && (
                <span className="text-gray-300">
                  Trump: <span className={`font-bold ${
                    gameState.trumpSuit === 'hearts' || gameState.trumpSuit === 'diamonds' ? 'text-red-600' : 'text-blue-600'
                  }`}>
                    {gameState.trumpSuit === 'hearts' ? '♥' :
                     gameState.trumpSuit === 'diamonds' ? '♦' :
                     gameState.trumpSuit === 'clubs' ? '♣' : '♠'} {gameState.trumpSuit}
                  </span>
                  {gameState.trumpDeclaredBy && (
                    <span className="text-gray-400 text-sm ml-1">
                      ({gameState.players.find(p => p.id === gameState.trumpDeclaredBy)?.nickname || 'Unknown'})
                    </span>
                  )}
                </span>
              )}
              {gameState.bid > 0 && (
                <div className="text-xl font-bold text-yellow-400">
                  Bid: {gameState.bid}
                  {gameState.bidderId && (
                    <span className="text-gray-400 text-sm ml-1">
                      ({gameState.players.find(p => p.id === gameState.bidderId)?.nickname || 'Unknown'})
                    </span>
                  )}
                </div>
              )}
              <button
                onClick={() => navigate('/')}
                className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg transition text-white"
              >
                Back to Lobby
              </button>
            </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        {/* Game Table - Fixed Layout */}
        <div className="relative min-h-[730px] bg-table-green rounded-2xl p-6 shadow-2xl border-4 border-amber-900/30">
          
          {/* Top Players Area - One on left, one on right */}
          <div className="absolute top-6 left-0 right-0 flex justify-between px-4">
            {/* Left Top Player */}
            {leftTopOpponent && (
              <div className={`bg-gray-800/90 backdrop-blur-sm rounded-xl p-4 border-2 transition-all w-72 ${
                gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftTopOpponent.id) 
                  ? 'border-blue-500 shadow-lg shadow-blue-500/50' 
                  : 'border-gray-600'
              }`}>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-white text-lg">{leftTopOpponent.nickname}</span>
                  <div className="flex gap-2">
                    {leftTopOpponent.bolts > 0 && (
                      <span className="text-red-500 text-sm font-bold" title="Bolts">⚡ {leftTopOpponent.bolts}</span>
                    )}
                    {leftTopOpponent.isOnBarrel && (
                      <span className="text-yellow-500 text-sm font-bold">🛢 Barrel</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="text-gray-400">Score: <span className="text-white font-bold">{leftTopOpponent.score}</span></div>
                  <div className="text-gray-400">Tricks: <span className="text-white font-bold">{leftTopOpponent.tricksWon}</span></div>
                  <div className="text-gray-400">Round: <span className="text-green-400 font-bold">{calculateTrickPoints(leftTopOpponent.id)}</span></div>
                </div>
                {gameState.phase === 'bidding' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftTopOpponent.id) && (
                  <div className="mt-2 text-sm text-blue-400 font-bold animate-pulse">Bidding now...</div>
                )}
                {gameState.phase === 'talon_open' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftTopOpponent.id) && (
                  <div className="mt-2 text-sm text-yellow-400 font-bold animate-pulse">Take the talon</div>
                )}
                {gameState.phase === 'give_cards' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftTopOpponent.id) && (
                  <div className="mt-2 text-sm text-green-400 font-bold animate-pulse">Give cards</div>
                )}
                {gameState.phase === 'declare_final_bid' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftTopOpponent.id) && (
                  <div className="mt-2 text-sm text-purple-400 font-bold animate-pulse">Declare final bid</div>
                )}
              </div>
            )}
            {/* Right Top Player */}
            {rightTopOpponent && (
              <div className={`bg-gray-800/90 backdrop-blur-sm rounded-xl p-4 border-2 transition-all w-72 ${
                gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === rightTopOpponent.id) 
                  ? 'border-blue-500 shadow-lg shadow-blue-500/50' 
                  : 'border-gray-600'
              }`}>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-white text-lg">{rightTopOpponent.nickname}</span>
                  <div className="flex gap-2">
                    {rightTopOpponent.bolts > 0 && (
                      <span className="text-red-500 text-sm font-bold" title="Bolts">⚡ {rightTopOpponent.bolts}</span>
                    )}
                    {rightTopOpponent.isOnBarrel && (
                      <span className="text-yellow-500 text-sm font-bold">🛢 Barrel</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="text-gray-400">Score: <span className="text-white font-bold">{rightTopOpponent.score}</span></div>
                  <div className="text-gray-400">Tricks: <span className="text-white font-bold">{rightTopOpponent.tricksWon}</span></div>
                  <div className="text-gray-400">Round: <span className="text-green-400 font-bold">{calculateTrickPoints(rightTopOpponent.id)}</span></div>
                </div>
                {gameState.phase === 'bidding' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === rightTopOpponent.id) && (
                  <div className="mt-2 text-sm text-blue-400 font-bold animate-pulse">Bidding now...</div>
                )}
                {gameState.phase === 'talon_open' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === rightTopOpponent.id) && (
                  <div className="mt-2 text-sm text-yellow-400 font-bold animate-pulse">Take the talon</div>
                )}
                {gameState.phase === 'give_cards' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === rightTopOpponent.id) && (
                  <div className="mt-2 text-sm text-green-400 font-bold animate-pulse">Give cards</div>
                )}
                {gameState.phase === 'declare_final_bid' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === rightTopOpponent.id) && (
                  <div className="mt-2 text-sm text-purple-400 font-bold animate-pulse">Declare final bid</div>
                )}
              </div>
            )}
          </div>

          {/* Left Player Area */}
          <div className="absolute left-6 top-1/2 transform -translate-y-1/2 w-72">
            {leftCenterOpponent && (
              <div className={`bg-gray-800/90 backdrop-blur-sm rounded-xl p-4 border-2 transition-all ${
                gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftCenterOpponent.id) 
                  ? 'border-blue-500 shadow-lg shadow-blue-500/50' 
                  : 'border-gray-600'
              }`}>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-white text-lg">{leftCenterOpponent.nickname}</span>
                  <div className="flex gap-2">
                    {leftCenterOpponent.bolts > 0 && (
                      <span className="text-red-500 text-sm font-bold" title="Bolts">⚡ {leftCenterOpponent.bolts}</span>
                    )}
                    {leftCenterOpponent.isOnBarrel && (
                      <span className="text-yellow-500 text-sm font-bold">🛢 Barrel</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="text-gray-400">Score: <span className="text-white font-bold">{leftCenterOpponent.score}</span></div>
                  <div className="text-gray-400">Tricks: <span className="text-white font-bold">{leftCenterOpponent.tricksWon}</span></div>
                  <div className="text-gray-400">Round: <span className="text-green-400 font-bold">{calculateTrickPoints(leftCenterOpponent.id)}</span></div>
                </div>
                {gameState.phase === 'bidding' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftCenterOpponent.id) && (
                  <div className="mt-2 text-sm text-blue-400 font-bold animate-pulse">Bidding now...</div>
                )}
                {gameState.phase === 'talon_open' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftCenterOpponent.id) && (
                  <div className="mt-2 text-sm text-yellow-400 font-bold animate-pulse">Take the talon</div>
                )}
                {gameState.phase === 'give_cards' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftCenterOpponent.id) && (
                  <div className="mt-2 text-sm text-green-400 font-bold animate-pulse">Give cards</div>
                )}
                {gameState.phase === 'declare_final_bid' && gameState.currentPlayerIndex === gameState.players.findIndex(p => p.id === leftCenterOpponent.id) && (
                  <div className="mt-2 text-sm text-purple-400 font-bold animate-pulse">Declare final bid</div>
                )}
              </div>
            )}
          </div>

          {/* Right Player Area - removed since top players cover this */}

          {/* Center Area - Current Trick and Talon */}
          <div className="absolute top-[30%] left-1/2 transform -translate-x-1/2 -translate-y-1/2">
            {/* Show Completed Trick instead of current trick during delay */}
            {showTrickEndDelay && lastCompletedTrick.length > 0 ? (
              // Completed Trick - 3 Fixed Slots with same layout
              <div className="bg-gray-800/90 backdrop-blur-sm rounded-xl p-4 border border-yellow-500">
                <h3 className="text-lg font-semibold text-yellow-400 mb-4 text-center">Completed Trick</h3>
                
                {/* Top Row - Two fixed slots */}
                <div className="flex justify-between w-[400px] mb-4">
                  {/* Top-Left Slot */}
                  {(() => {
                    const cardData = lastCompletedTrick.find(c => getPlayerSeatPosition(c.playerId) === 'top-left')
                    if (cardData) {
                      return (
                        <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                          <div className="text-xl font-bold">{cardData.card.rank}</div>
                          <div className={`text-2xl ${
                            cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                          }`}>
                            {cardData.card.suit === 'hearts' ? '♥' :
                             cardData.card.suit === 'diamonds' ? '♦' :
                             cardData.card.suit === 'clubs' ? '♣' : '♠'}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                          </div>
                        </div>
                      )
                    }
                    return <div className="w-20 h-28" />
                  })()}
                  
                  {/* Top-Right Slot */}
                  {(() => {
                    const cardData = lastCompletedTrick.find(c => getPlayerSeatPosition(c.playerId) === 'top-right')
                    if (cardData) {
                      return (
                        <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                          <div className="text-xl font-bold">{cardData.card.rank}</div>
                          <div className={`text-2xl ${
                            cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                          }`}>
                            {cardData.card.suit === 'hearts' ? '♥' :
                             cardData.card.suit === 'diamonds' ? '♦' :
                             cardData.card.suit === 'clubs' ? '♣' : '♠'}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                          </div>
                        </div>
                      )
                    }
                    return <div className="w-20 h-28" />
                  })()}
                </div>
                
                {/* Bottom Row - Center slot */}
                <div className="flex justify-center">
                  {(() => {
                    const cardData = lastCompletedTrick.find(c => getPlayerSeatPosition(c.playerId) === 'bottom')
                    if (cardData) {
                      return (
                        <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                          <div className="text-xl font-bold">{cardData.card.rank}</div>
                          <div className={`text-2xl ${
                            cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                          }`}>
                            {cardData.card.suit === 'hearts' ? '♥' :
                             cardData.card.suit === 'diamonds' ? '♦' :
                             cardData.card.suit === 'clubs' ? '♣' : '♠'}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                          </div>
                        </div>
                      )
                    }
                    return <div className="w-20 h-28" />
                  })()}
                </div>
              </div>
            ) : (
              // Current Trick - 3 Fixed Slots (always visible during trick_playing)
              gameState.phase === 'trick_playing' && (() => {
                const cardsBySeat = getCardsBySeat()
                return (
                <div className="bg-gray-800/90 backdrop-blur-sm rounded-xl p-4 border border-gray-600">
                  <h3 className="text-lg font-semibold text-white mb-4 text-center">Current Trick</h3>
                  
                  {/* Top Row - Two fixed slots */}
                  <div className="flex justify-between w-[400px] mb-4">
                    {/* Top-Left Slot - Fixed position (for left opponent) */}
                    {(() => {
                      const cardData = cardsBySeat['top-left']
                      if (cardData) {
                        return (
                          <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                            <div className="text-xl font-bold">{cardData.card.rank}</div>
                            <div className={`text-2xl ${
                              cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                            }`}>
                              {cardData.card.suit === 'hearts' ? '♥' :
                               cardData.card.suit === 'diamonds' ? '♦' :
                               cardData.card.suit === 'clubs' ? '♣' : '♠'}
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                            </div>
                          </div>
                        )
                      }
                      // Empty slot placeholder
                      return (
                        <div className="bg-gray-700/50 border-2 border-dashed border-gray-600 rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center">
                          <div className="text-gray-500 text-xs">Ожидает</div>
                        </div>
                      )
                    })()}
                    
                    {/* Top-Right Slot - Fixed position (for right opponent) */}
                    {(() => {
                      const cardData = cardsBySeat['top-right']
                      if (cardData) {
                        return (
                          <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                            <div className="text-xl font-bold">{cardData.card.rank}</div>
                            <div className={`text-2xl ${
                              cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                            }`}>
                              {cardData.card.suit === 'hearts' ? '♥' :
                               cardData.card.suit === 'diamonds' ? '♦' :
                               cardData.card.suit === 'clubs' ? '♣' : '♠'}
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                            </div>
                          </div>
                        )
                      }
                      // Empty slot placeholder
                      return (
                        <div className="bg-gray-700/50 border-2 border-dashed border-gray-600 rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center">
                          <div className="text-gray-500 text-xs">Ожидает</div>
                        </div>
                      )
                    })()}
                  </div>
                  
                  {/* Bottom Row - Center slot (for current player) */}
                  <div className="flex justify-center">
                    {(() => {
                      const cardData = cardsBySeat['bottom']
                      if (cardData) {
                        return (
                          <div className="bg-white text-black rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center shadow-lg">
                            <div className="text-xl font-bold">{cardData.card.rank}</div>
                            <div className={`text-2xl ${
                              cardData.card.suit === 'hearts' || cardData.card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                            }`}>
                              {cardData.card.suit === 'hearts' ? '♥' :
                               cardData.card.suit === 'diamonds' ? '♦' :
                               cardData.card.suit === 'clubs' ? '♣' : '♠'}
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              {gameState.players.find(p => p.id === cardData.playerId)?.nickname.substring(0, 8)}
                            </div>
                          </div>
                        )
                      }
                      // Empty slot placeholder
                      return (
                        <div className="bg-gray-700/50 border-2 border-dashed border-gray-600 rounded-lg p-2 w-20 h-28 flex flex-col items-center justify-center">
                          <div className="text-gray-500 text-xs">Ожидает</div>
                        </div>
                      )
                    })()}
                  </div>
                </div>
                )
              })()
            )}

            {/* Talon Display */}
            {gameState.phase === 'talon_open' && gameState.talon.length > 0 && (
              <div className="bg-gray-800/90 backdrop-blur-sm rounded-xl p-6 border border-gray-600">
                <h3 className="text-lg font-semibold text-white mb-4 text-center">Talon</h3>
                <div className="flex gap-2 justify-center">
                  {gameState.talon.map((_card, index) => (
                    <div
                      key={index}
                      className="bg-gradient-to-br from-blue-600 to-blue-800 border-2 border-blue-400 rounded-lg p-3 w-16 h-24 flex items-center justify-center shadow-lg"
                    >
                      <span className="text-3xl text-white font-bold">?</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Score History Table - Right Side Panel */}
          <div className="absolute right-6 top-1/2 transform -translate-y-1/2 w-48">
            <div className="bg-gray-800/90 backdrop-blur-sm rounded-xl border-2 border-gray-600 shadow-lg overflow-hidden">
              <div className="bg-gray-900/80 px-4 py-3 border-b border-gray-700">
                <h3 className="text-lg font-semibold text-white text-center">Score History</h3>
                <p className="text-xs text-gray-400 text-center mt-1">Last 10 rounds</p>
              </div>
              
              {scoreHistory.length > 0 ? (
                <div className="max-h-96 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-700/50 sticky top-0">
                        <tr>
                          <th className="px-1 py-1 text-left text-gray-300 font-semibold border-b border-gray-600">#</th>
                          {gameState.players.map(player => (
                            <th key={player.id} className="px-1 py-1 text-center text-gray-300 font-semibold border-b border-gray-600 whitespace-nowrap">
                              {player.nickname.length > 6 ? player.nickname.substring(0, 6) + '...' : player.nickname}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {scoreHistory.map((entry, index) => (
                          <tr key={index} className={`${index % 2 === 0 ? 'bg-gray-800/50' : 'bg-gray-800/30'} hover:bg-gray-700/50 transition-colors`}>
                            <td className="px-1 py-1 text-gray-300 border-b border-gray-700 font-medium">
                              #{entry.roundNumber}
                            </td>
                            {gameState.players.map(player => (
                              <td key={player.id} className="px-1 py-1 text-center text-gray-200 border-b border-gray-700 font-mono">
                                <span className="mr-1">{entry.scores[player.id] || 0}</span>
                                {entry.bolts && entry.bolts[player.id] > 0 && (
                                  <span className="text-red-500 text-xs" title={`${entry.bolts[player.id]} bolts`}>⚡</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                </div>
              ) : (
                <div className="px-4 py-8 text-center text-gray-500 text-sm">
                  No rounds completed yet
                </div>
              )}
            </div>
          </div>

          {/* Bottom Area - Player's Hand */}
          <div className="absolute bottom-6 left-1/2 transform -translate-x-1/2 w-full max-w-5xl">
            {currentPlayer && (
              <div className="bg-gray-800/90 backdrop-blur-sm rounded-xl p-6 border-2 border-gray-600">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-white">Your Hand ({currentPlayer.hand.length} cards)</h3>
                    <div className="text-sm text-gray-400 mt-1">
                      Score: <span className="text-white font-bold">{currentPlayer.score}</span> | 
                      Tricks: <span className="text-white font-bold">{currentPlayer.tricksWon}</span> | 
                      Round: <span className="text-green-400 font-bold">{calculateTrickPoints(currentPlayer.id)}</span>
                      {currentPlayer.bolts > 0 && (
                        <span className="ml-2 text-red-500 font-bold" title="Bolts">⚡ {currentPlayer.bolts}</span>
                      )}
                    </div>
                  </div>
                  {gameState.phase === 'trick_playing' && isCurrentPlayer && (
                    <div className="text-sm text-blue-400 font-bold animate-pulse">Your turn to play</div>
                  )}
                </div>

                {/* Give Cards Phase Info */}
                {gameState.phase === 'give_cards' && (
                  <div className="mb-4 p-4 bg-gray-700/50 rounded-lg border border-gray-600">
                    <p className="text-sm text-gray-300 mb-2">
                      Select 2 cards to give away, then select opponents to receive them:
                    </p>
                    <div className="flex gap-4">
                      <p className="text-sm">
                        Selected cards: <span className="text-yellow-400 font-bold">{selectedCards.length}/2</span>
                        {selectedCards.length > 0 && (
                          <span className="ml-2 text-gray-400">
                            {selectedCards.map(c => `${c.rank}${c.suit[0]}`).join(', ')}
                          </span>
                        )}
                      </p>
                      <p className="text-sm">
                        Selected targets: <span className="text-yellow-400 font-bold">{selectedTargets.length}/2</span>
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 flex-wrap justify-center">
                  {currentPlayer.hand.map((card, index) => {
                    const isSelected = selectedCards.some(c => c.rank === card.rank && c.suit === card.suit)
                    return (
                      <button
                        key={index}
                        onClick={() => {
                          if (gameState.phase === 'give_cards' && isCurrentPlayer) {
                            toggleCardSelection(card)
                          } else if (gameState.phase === 'trick_playing' && isCurrentPlayer) {
                            handlePlayCard(card)
                          }
                        }}
                        disabled={
                          !isCurrentPlayer || 
                          (gameState.phase !== 'give_cards' && gameState.phase !== 'trick_playing') ||
                          (gameState.phase === 'give_cards' && selectedCards.length >= 2 && !isSelected)
                        }
                        className={`bg-white text-black rounded-lg p-2 w-16 h-24 flex flex-col items-center justify-center transition-all shadow-md ${
                          isCurrentPlayer && (gameState.phase === 'give_cards' || gameState.phase === 'trick_playing' || gameState.phase === 'redeal_request')
                            ? 'hover:bg-gray-100 cursor-pointer transform hover:scale-105 hover:shadow-xl'
                            : 'opacity-60 cursor-not-allowed'
                        } ${isSelected ? 'ring-3 ring-yellow-500 bg-yellow-50' : ''}`}
                      >
                        <div className="text-lg font-bold">{card.rank}</div>
                        <div className={`text-xl ${
                          card.suit === 'hearts' || card.suit === 'diamonds' ? 'text-red-600' : 'text-black'
                        }`}>
                          {card.suit === 'hearts' ? '♥' :
                           card.suit === 'diamonds' ? '♦' :
                           card.suit === 'clubs' ? '♣' : '♠'}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">{card.value}pt</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Give Cards - Target Players Selection */}
            {gameState.phase === 'give_cards' && currentPlayer && otherPlayers.length > 0 && (
              <div className="mt-4 bg-gray-800/90 backdrop-blur-sm rounded-xl p-6 border-2 border-gray-600">
                <h3 className="text-lg font-semibold text-white mb-4">Select Opponents to Receive Cards</h3>
                <div className="flex gap-4 flex-wrap justify-center">
                  {otherPlayers.map(player => (
                    <button
                      key={player.id}
                      onClick={() => toggleTargetSelection(player.id)}
                      disabled={selectedTargets.length >= 2 && !selectedTargets.includes(player.id)}
                      className={`bg-gray-700 rounded-lg p-4 min-w-32 transition-all ${
                        selectedTargets.includes(player.id)
                          ? 'ring-2 ring-yellow-500 bg-yellow-900 shadow-lg shadow-yellow-500/30'
                          : 'hover:bg-gray-600'
                      } ${selectedTargets.length >= 2 && !selectedTargets.includes(player.id) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="font-medium text-white">{player.nickname}</div>
                      <div className="text-sm text-gray-400">Score: {player.score}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-6 flex gap-4 justify-center flex-wrap">
              {gameState.phase === 'waiting' && isCurrentPlayer && (
                <button
                  onClick={handleStartGame}
                  className="bg-green-600 hover:bg-green-700 px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                >
                  Start Game
                </button>
              )}

              {gameState.phase === 'redeal_request' && gameState.redealAllowedForPlayerId === user?.id && (
                <div className="flex flex-col gap-4 w-full max-w-md mx-auto">
                  <div className="bg-yellow-600/20 border-2 border-yellow-500 rounded-lg p-4 text-center">
                    <p className="text-yellow-400 font-bold text-lg mb-2">Пересдача карт</p>
                    <p className="text-gray-300 text-sm">
                      {gameState.redealCondition?.reason || 'Условия для пересдачи выполнены. Хотите запросить пересдачу карт?'}
                    </p>
                    <p className="text-gray-400 text-xs mt-2">
                      При пересдаче номер раунда и первый игрок не меняются
                    </p>
                  </div>
                  <div className="flex gap-4 justify-center">
                    <button
                      onClick={() => handleRedealDecision(true)}
                      className="bg-red-600 hover:bg-red-700 px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                    >
                      Пересдача карт
                    </button>
                    <button
                      onClick={() => handleRedealDecision(false)}
                      className="bg-green-600 hover:bg-green-700 px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                    >
                      Оставить карты
                    </button>
                  </div>
                </div>
              )}

              {gameState.phase === 'bidding' && isCurrentPlayer && (
                <div className="flex flex-col gap-4 w-full">
                  <div className="flex gap-2 flex-wrap justify-center">
                    {getValidBidAmounts().slice(0, 5).map((bid: number) => (
                      <button
                        key={bid}
                        onClick={() => handlePlaceBid(bid)}
                        className="bg-blue-600 hover:bg-blue-700 px-4 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                      >
                        Bid {bid}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 flex-wrap justify-center">
                    {getValidBidAmounts().slice(5, 10).map((bid: number) => (
                      <button
                        key={bid}
                        onClick={() => handlePlaceBid(bid)}
                        className="bg-blue-600 hover:bg-blue-700 px-4 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                      >
                        Bid {bid}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={handlePassBid}
                    className="bg-gray-600 hover:bg-gray-700 px-6 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg mx-auto block"
                  >
                    Pass
                  </button>
                </div>
              )}

              {gameState.phase === 'talon_open' && isCurrentPlayer && (
                <button
                  onClick={handleTakeTalon}
                  className="bg-yellow-600 hover:bg-yellow-700 px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg"
                >
                  Take Talon
                </button>
              )}

              {gameState.phase === 'give_cards' && isCurrentPlayer && (
                <button
                  onClick={handleGiveCards}
                  disabled={selectedCards.length !== 2 || selectedTargets.length !== 2}
                  className={`bg-green-600 px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg ${
                    selectedCards.length === 2 && selectedTargets.length === 2
                      ? 'hover:bg-green-700 cursor-pointer'
                      : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  Give Cards ({selectedCards.length}/2, {selectedTargets.length}/2)
                </button>
              )}

              {gameState.phase === 'declare_final_bid' && isCurrentPlayer && (
                <div className="flex gap-4 items-center flex-wrap justify-center">
                  <select
                    value={finalBidAmount}
                    onChange={(e) => setFinalBidAmount(Number(e.target.value))}
                    className="bg-gray-700 text-white px-4 py-3 rounded-lg w-40 shadow-lg"
                  >
                    {validBids.map((bid) => (
                      <option key={bid} value={bid}>
                        {bid}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleKeepCurrentBid}
                    className="bg-blue-600 hover:bg-blue-700 px-4 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg whitespace-nowrap"
                  >
                    Keep current bid
                  </button>
                  <button
                    onClick={handleDeclareFinalBid}
                    disabled={finalBidAmount < (gameState?.bid || 0)}
                    className={`bg-purple-600 px-6 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg ${
                      finalBidAmount >= (gameState?.bid || 0)
                        ? 'hover:bg-purple-700 cursor-pointer'
                        : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    Declare Final Bid
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}