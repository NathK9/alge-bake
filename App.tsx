/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ChefHat, 
  ShoppingBag, 
  ArrowRight, 
  RotateCcw, 
  CheckCircle2, 
  XCircle,
  Play,
  Award,
  BookOpen
} from 'lucide-react';
import confetti from 'canvas-confetti';

// --- TYPES ---
type Ingredient = {
  id: string;
  name: string;
  variable: string;
  unit: string;
  color: string;
};

type GameState = 'START' | 'PLAYING' | 'SUCCESS' | 'GAMEOVER';

type Problem = {
  id: string;
  type: 'substitution' | 'equation' | 'simplification';
  expression: string;
  question: string;
  answer: number | string;
  options?: (number | string)[];
  displayVariables?: Record<string, number>;
  orderItem: string;
  customerRequest?: string;
};

// --- CONSTANTS ---
const CUSTOMERS = [
  'Farmer Joe',
  'Baker Bob',
  'Sweet Sue',
  'Granny Smith',
  'Little Timmy',
  'Chef Charlie',
];

const INITIAL_PROBLEMS: Problem[] = [
  {
    id: '1',
    type: 'substitution',
    expression: '2f',
    question: 'How much flour do we need if f = 50g?',
    answer: 100,
    displayVariables: { f: 50 },
    orderItem: 'Croissant',
    options: [50, 100, 150, 200],
  },
  {
    id: '2',
    type: 'substitution',
    expression: '3s + 10',
    question: 'How much sugar do we need if s = 20g?',
    answer: 70,
    displayVariables: { s: 20 },
    orderItem: 'Cupcake',
    options: [60, 70, 80, 90],
  },
  {
    id: '3',
    type: 'equation',
    expression: '2b = 40',
    question: 'Find the amount of butter (b) needed.',
    answer: 20,
    orderItem: 'Tea Biscuit',
    options: [10, 20, 30, 40],
  },
  {
    id: '4',
    type: 'simplification',
    expression: '3e + 2e',
    question: 'Simplify the expression for eggs.',
    answer: '5e',
    orderItem: 'Omelette Roll',
    options: ['32e', '5e', 'e', '6e'],
  },
];

// --- SOUND MANAGER ---
const SoundManager = {
  ctx: null as AudioContext | null,

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
  },

  play(freq: number, type: OscillatorType = 'sine', duration: number = 0.1, volume: number = 0.1) {
    try {
      this.init();
      if (!this.ctx || this.ctx.state === 'suspended') {
        this.ctx?.resume();
      }
      
      const ctx = this.ctx!;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {
      console.warn('Audio playback failed', e);
    }
  },

  correct() {
    this.play(523.25, 'triangle', 0.2, 0.1); // C5
    setTimeout(() => this.play(659.25, 'triangle', 0.3, 0.1), 100); // E5
  },

  wrong() {
    this.play(220, 'sawtooth', 0.3, 0.1); // A3
    setTimeout(() => this.play(164.81, 'sawtooth', 0.4, 0.1), 100); // E3
  },

  load() {
    this.play(880, 'sine', 0.05, 0.05); // A5
  }
};

export default function App() {
  const [playerName, setPlayerName] = useState('Celia');
  const [gameState, setGameState] = useState<GameState>('START');
  const [score, setScore] = useState(0);
  const [currentProblemIndex, setCurrentProblemIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | string | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [difficulty, setDifficulty] = useState(1);
  const [problems, setProblems] = useState<Problem[]>(INITIAL_PROBLEMS);
  const [isLoading, setIsLoading] = useState(false);

  const currentProblem = problems[currentProblemIndex];

  const fetchNewProblem = async (diff: number) => {
    setIsLoading(true);
    SoundManager.load();
    try {
      const response = await fetch('./api/generate-problem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ difficulty: diff }),
      });
      if (response.ok) {
        const newProblem = await response.json();
        return { ...newProblem, id: Date.now().toString() };
      }
    } catch (error) {
      console.error('Failed to fetch problem:', error);
    } finally {
      setIsLoading(false);
    }
    return null;
  };

  const startGame = async () => {
    if (!playerName.trim()) return;
    SoundManager.init();
    setGameState('PLAYING');
    setIsLoading(true);
    setScore(0);
    setCurrentProblemIndex(0);
    setFeedback(null);
    setSelectedOption(null);
    
    // Fetch a fresh batch of 5 problems or just one at a time?
    // Let's start with just one and fetch more as we go.
    const firstProblem = await fetchNewProblem(1);
    if (firstProblem) {
      setProblems([firstProblem]);
    } else {
      // Fallback to initial if API fails
      setProblems(INITIAL_PROBLEMS);
    }
    setIsLoading(false);
  };

  const handleOptionClick = async (option: number | string) => {
    if (feedback || isLoading) return;
    setSelectedOption(option);
    
    if (option === currentProblem.answer) {
      SoundManager.correct();
      setFeedback('correct');
      setScore(s => s + 10);
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#d97706', '#fbbf24']
      });
      
      setTimeout(async () => {
        if (currentProblemIndex < 4) { // Let's do 5 rounds
          const nextDiff = Math.min(5, Math.ceil((currentProblemIndex + 2) / 2));
          const nextProblem = await fetchNewProblem(nextDiff);
          if (nextProblem) {
            setProblems(prev => [...prev, nextProblem]);
            setCurrentProblemIndex(i => i + 1);
            setFeedback(null);
            setSelectedOption(null);
          } else {
            // End game if we can't fetch more? 
            // Or just use local?
            setGameState('SUCCESS');
          }
        } else {
          setGameState('SUCCESS');
        }
      }, 2000);
    } else {
      SoundManager.wrong();
      setFeedback('wrong');
      setTimeout(() => {
        setFeedback(null);
        setSelectedOption(null);
      }, 1500);
    }
  };

  return (
    <div className="min-h-screen bg-bakery-bg flex flex-col items-center justify-center p-4 md:p-8 overflow-hidden font-sans text-bakery-brown">
      <AnimatePresence mode="wait">
        {gameState === 'START' && (
          <motion.div
            key="start"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            className="text-center max-w-lg w-full brutalist-card p-12 bg-white"
          >
            <div className="flex justify-center mb-8">
              <div className="w-24 h-24 bg-bakery-pink rounded-3xl border-4 border-bakery-brown flex items-center justify-center shadow-[6px_6px_0px_#5E3023]">
                <ChefHat className="w-12 h-12 text-bakery-brown" />
              </div>
            </div>
            <h1 className="text-5xl font-black text-bakery-brown mb-4 tracking-tight uppercase">
              Algebra Bakery
            </h1>
            <p className="text-bakery-pink font-black uppercase tracking-widest text-sm mb-8">
              Year 7 Math Kitchen (Gemini Powered)
            </p>
            <p className="text-stone-600 mb-10 text-lg leading-relaxed font-medium">
              Step into the kitchen! Solve algebraic puzzles to prepare the finest pastries in town. Perfect for Year 7 revision.
            </p>
            
            <div className="mb-8 text-left">
              <label htmlFor="playerName" className="block text-xs font-black text-bakery-pink uppercase tracking-widest mb-2 ml-1">
                Baker's Name
              </label>
              <input
                id="playerName"
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name..."
                className="w-full bg-bakery-bg border-4 border-bakery-brown p-4 rounded-2xl text-bakery-brown font-black text-xl placeholder:text-stone-300 focus:outline-none focus:ring-4 focus:ring-bakery-yellow/30 transition-all"
              />
            </div>

            <button
              onClick={startGame}
              disabled={isLoading || !playerName.trim()}
              className="w-full bg-bakery-yellow text-bakery-brown font-black py-5 px-8 brutalist-button text-xl flex items-center justify-center gap-3 group uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Preheating...' : 'Start Baking'} <Play className="w-6 h-6 group-hover:scale-110 transition-transform fill-current" />
            </button>
          </motion.div>
        )}

        {gameState === 'PLAYING' && (
          <motion.div
            key="playing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full max-w-6xl grid grid-cols-1 md:grid-cols-12 gap-10"
          >
            {/* Header / HUD */}
            <header className="md:col-span-12 flex flex-col md:flex-row justify-between items-center gap-6">
              <div className="flex items-center gap-5">
                <div className="w-16 h-16 bg-bakery-pink rounded-2xl border-4 border-bakery-brown flex items-center justify-center shadow-[4px_4px_0px_#5E3023]">
                  <span className="text-3xl">🧁</span>
                </div>
                <div>
                  <h1 className="text-3xl font-black text-bakery-brown tracking-tight uppercase">Algebra Bakery</h1>
                  <p className="text-bakery-pink font-bold uppercase tracking-widest text-xs">Baker {playerName}'s Station</p>
                </div>
              </div>
              
              <div className="flex gap-6">
                <div className="bg-white px-8 py-4 rounded-full border-4 border-bakery-brown shadow-[4px_4px_0px_#5E3023] flex items-center gap-4">
                  <span className="font-black text-bakery-brown text-sm">ORDER {currentProblemIndex + 1}/5</span>
                  <div className="w-24 h-4 bg-stone-100 rounded-full overflow-hidden border-2 border-bakery-brown">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${((currentProblemIndex) / 5) * 100}%` }}
                      className="h-full bg-bakery-green" 
                    />
                  </div>
                </div>
                <div className="bg-bakery-yellow px-8 py-4 rounded-full border-4 border-bakery-brown shadow-[4px_4px_0px_#5E3023] flex items-center gap-3">
                  <span className="text-xl">✨</span>
                  <span className="font-black text-bakery-brown text-xl">{score} pts</span>
                </div>
              </div>
            </header>

            {/* Left Column: Recipe Card */}
            <div className="md:col-span-4 flex flex-col gap-8">
              <motion.div 
                layoutId="customer"
                className="brutalist-card p-8 bg-white flex flex-col h-full min-h-[400px]"
              >
                {!isLoading && currentProblem ? (
                  <>
                    <div className="flex justify-between items-start mb-6">
                      <h2 className="text-xl font-black text-bakery-brown underline decoration-bakery-pink decoration-4 uppercase">Today's Order</h2>
                      <span className="text-xs font-black bg-bakery-blue text-white px-3 py-1 rounded-lg border-2 border-bakery-brown uppercase">LEVEL {Math.min(5, Math.ceil((currentProblemIndex + 1)/2))}</span>
                    </div>
                    
                    <div className="flex-1 flex flex-col justify-center items-center text-center py-6">
                      <div className="mb-6 w-32 h-32 bg-stone-50 rounded-full flex items-center justify-center text-6xl shadow-inner border-4 border-stone-100">
                        {currentProblemIndex % 2 === 0 ? '🥐' : '🧁'}
                      </div>
                      <h3 className="text-2xl font-black text-bakery-brown mb-2 uppercase">{currentProblem.orderItem}</h3>
                      <p className="text-stone-600 font-bold mb-8 italic text-sm">
                        "{currentProblem.customerRequest || 'I have a special request...'}"
                      </p>
                      
                      <div className="bg-bakery-bg p-8 rounded-2xl border-4 border-dashed border-bakery-pink w-full">
                        <p className="text-4xl font-black text-bakery-brown tracking-widest font-mono">
                          {currentProblem.expression}
                        </p>
                      </div>
                    </div>

                    <div className="mt-8 pt-6 border-t-4 border-bakery-bg flex justify-between">
                      <div className="text-center">
                        <p className="text-[10px] font-black text-stone-400 uppercase">Customer</p>
                        <p className="text-sm font-black text-bakery-brown">{CUSTOMERS[currentProblemIndex % CUSTOMERS.length]}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-[10px] font-black text-stone-400 uppercase">Status</p>
                        <p className="text-sm font-black text-bakery-green">BAKING...</p>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center space-y-4">
                    <div className="w-16 h-16 border-4 border-bakery-yellow border-t-transparent rounded-full animate-spin" />
                    <p className="text-bakery-pink font-black uppercase tracking-widest text-sm text-center">Mixing the Batter...</p>
                  </div>
                )}
              </motion.div>
            </div>

            {/* Right Column: Pantry & Workspace */}
            <div className="md:col-span-8 flex flex-col gap-8">
              {/* Pantry: The Variables */}
              <div className="bg-bakery-blue rounded-[40px] border-4 border-bakery-brown shadow-[8px_8px_0px_#5E3023] p-8 flex justify-around items-center min-h-[140px]">
                {!isLoading && currentProblem ? (
                  currentProblem.displayVariables ? (
                    Object.entries(currentProblem.displayVariables).map(([variable, value]) => (
                      <div key={variable} className="flex flex-col items-center group">
                        <div className="w-14 h-14 bg-white rounded-2xl mb-3 flex items-center justify-center text-3xl shadow-[4px_4px_0px_#5E3023] border-2 border-bakery-brown transition-transform group-hover:-translate-y-1">
                          {variable === 'f' ? '🌾' : variable === 's' ? '🍯' : variable === 'b' ? '🧈' : variable === 'e' ? '🥚' : '🥛'}
                        </div>
                        <p className="text-white font-black text-2xl tracking-tight">{variable} = {value}</p>
                      </div>
                    ))
                  ) : (
                    <div className="flex flex-col items-center">
                      <p className="text-white font-black text-xl italic opacity-80 uppercase tracking-widest">Simplification Challenge!</p>
                    </div>
                  )
                ) : (
                   <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden">
                     <motion.div 
                        animate={{ x: ['-100%', '100%'] }} 
                        transition={{ repeat: Infinity, duration: 1.5, ease: 'linear' }}
                        className="w-1/2 h-full bg-white/40"
                      />
                   </div>
                )}
              </div>

              {/* Mixing Bowl Workspace */}
              <div className="flex-1 bg-bakery-green rounded-[40px] border-4 border-bakery-brown shadow-[8px_8px_0px_#5E3023] relative overflow-hidden flex flex-col items-center justify-center p-12 min-h-[400px]">
                {/* Decorative circles */}
                <div className="absolute top-10 left-10 w-20 h-20 bg-white/10 rounded-full" />
                <div className="absolute bottom-10 right-10 w-40 h-40 bg-white/10 rounded-full" />
                
                <AnimatePresence>
                  {feedback === 'correct' && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.5, rotate: -10 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 1.5 }}
                      className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-bakery-green border-4 border-bakery-brown rounded-[36px]"
                    >
                      <CheckCircle2 className="w-32 h-32 text-white mb-6" />
                      <h2 className="text-5xl font-black text-white uppercase tracking-tighter shadow-sm">Perfect Bake!</h2>
                    </motion.div>
                  )}
                  {feedback === 'wrong' && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.5, rotate: 10 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 1.5 }}
                      className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-bakery-red border-4 border-bakery-brown rounded-[36px]"
                    >
                      <XCircle className="w-32 h-32 text-white mb-6" />
                      <h2 className="text-5xl font-black text-white uppercase tracking-tighter">Too Salty!</h2>
                      <p className="text-white font-black text-xl uppercase mt-2">Check the pantry again</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="z-10 w-full">
                  <div className="text-center mb-10">
                    <h2 className="text-3xl font-black text-bakery-brown mb-8 uppercase tracking-tight">
                      {currentProblem.question}
                    </h2>
                  </div>

                  <div className="grid grid-cols-2 gap-6">
                    {currentProblem.options?.map((option) => (
                      <button
                        key={option}
                        onClick={() => handleOptionClick(option)}
                        disabled={!!feedback}
                        className={`
                          p-8 text-2xl font-black transition-all duration-200 brutalist-button
                          ${selectedOption === option 
                            ? (option === currentProblem.answer ? 'bg-white text-bakery-green border-bakery-brown' : 'bg-white text-bakery-red border-bakery-brown')
                            : 'bg-white text-bakery-brown hover:bg-stone-50'
                          }
                          disabled:cursor-not-allowed uppercase
                        `}
                      >
                        {option}
                        {currentProblem.type === 'substitution' && typeof option === 'number' && 'g'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {gameState === 'SUCCESS' && (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.8, rotate: -5 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            className="text-center max-w-lg w-full brutalist-card p-12 bg-bakery-green"
          >
            <div className="flex justify-center mb-8">
              <div className="w-28 h-28 bg-bakery-yellow rounded-full border-4 border-bakery-brown flex items-center justify-center shadow-[6px_6px_0px_#5E3023] relative">
                <Award className="w-16 h-16 text-bakery-brown" />
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
                  className="absolute -inset-3 border-4 border-dashed border-bakery-brown/20 rounded-full"
                />
              </div>
            </div>
            <h1 className="text-5xl font-black mb-4 text-white uppercase tracking-tighter">
              Master Baker!
            </h1>
            <p className="text-white/90 mb-10 text-xl font-bold leading-relaxed">
              Every pastry was perfect. You've conquered the math behind the masterpieces!
            </p>
            
            <div className="bg-white border-4 border-bakery-brown p-8 rounded-3xl mb-10 shadow-[4px_4px_0px_rgba(0,0,0,0.1)]">
              <div className="text-stone-400 text-sm uppercase font-black tracking-widest mb-2">Grand Total</div>
              <div className="text-6xl font-black text-bakery-brown">{score} PTS</div>
            </div>

            <button
              onClick={startGame}
              className="w-full bg-bakery-brown text-white font-black py-5 px-8 rounded-2xl border-4 border-black shadow-[4px_4px_0px_rgba(255,255,255,0.2)] transition-all hover:bg-black flex items-center justify-center gap-3 group text-xl uppercase tracking-widest"
            >
              Reheat the Oven <RotateCcw className="w-6 h-6 group-hover:rotate-180 transition-transform duration-700" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
        className="mt-12 flex items-center gap-4 text-bakery-brown font-black uppercase text-xs tracking-[0.3em] opacity-40"
      >
        <span>Math Kitchen</span>
        <div className="h-1 w-16 bg-bakery-brown rounded-full" />
        <span>Batch 2026</span>
      </motion.div>
    </div>
  );
}
