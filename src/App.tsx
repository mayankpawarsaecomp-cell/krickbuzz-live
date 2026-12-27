
import { useEffect, useRef, useState } from 'react';
import { PlayerScorecardView, type PlayerScorecard } from './PlayerScorecard';


type VoiceRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type VoiceWindow = Window & {
  SpeechRecognition?: new () => VoiceRecognition;
  webkitSpeechRecognition?: new () => VoiceRecognition;
};

type LiveBall = {
  seq: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  runs: number;
  wickets: number;
  extras?: string | null;
  commentary?: string | null;
  createdAt: string;
};

type LiveScore = {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
};


type SavedScorecard = {
  score: LiveScore;
  deliveries: LiveBall[];
  savedAt: string;
};

const SCORECARD_KEY = 'krikbuzz_scorecard_v1';

function loadSavedScorecard(): SavedScorecard | null {
  try {
    const raw = localStorage.getItem(SCORECARD_KEY);
    if (!raw) return null;

    const saved = JSON.parse(raw) as SavedScorecard;

    if (!saved.score || !Array.isArray(saved.deliveries)
        || !saved.savedAt) return null;

    return saved;
  } catch {
    return null;
  }
}

const initialDeliveries: LiveBall[] = [];

const initialScore: LiveScore = {
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  overs: '0.0',
};

type ChatMessage = {
  id: string;
  text: string;
  createdAt: string;
  user: { id: string; name: string };
};

type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  points: number;
};

const tabs = ['Overview', 'Predictions', 'Leaderboard', 'Fan Chat', 'Ask the Match'];

function loadPlayerCard(): PlayerScorecard | null {
  try {
    const raw = localStorage.getItem('krikbuzz_player_card_v1');
    return raw ? JSON.parse(raw) as PlayerScorecard : null;
  } catch { return null; }
}

function App() {
  const [playerCard, setPlayerCard] = useState<PlayerScorecard | null>(loadPlayerCard);
  const playerSeq = useRef(playerCard?.seq ?? -1);
  const [activeTab, setActiveTab] = useState('Overview');
  const [selectedBucket, setSelectedBucket] = useState('');
  const [predictionSubmitted, setPredictionSubmitted] = useState(false);
  const [predictionBusy, setPredictionBusy] = useState(false);
  const [predictionError, setPredictionError] = useState('');

  const [deliveries, setDeliveries] = useState<LiveBall[]>(() => loadSavedScorecard()?.deliveries ?? initialDeliveries);
  const [score, setScore] = useState<LiveScore>(() => loadSavedScorecard()?.score ?? initialScore);
  const [connectionStatus, setConnectionStatus] = useState('Connecting');
  const [online, setOnline] = useState(navigator.onLine);
  const [savedAt, setSavedAt] = useState(
    () => loadSavedScorecard()?.savedAt ?? ''
  );

  useEffect(() => {
    const updateNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateNetwork);
    window.addEventListener('offline', updateNetwork);

    return () => {
      window.removeEventListener('online', updateNetwork);
      window.removeEventListener('offline', updateNetwork);
    };
  }, []);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [chatToken, setChatToken] = useState(() => localStorage.getItem('krikbuzz_token') || '');
  const [pushStatus, setPushStatus] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  const [chatEmail, setChatEmail] = useState('');
  const [chatPassword, setChatPassword] = useState('');
  const [chatName, setChatName] = useState('');
  const [chatText, setChatText] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [askQuestion, setAskQuestion] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  const enableWicketAlerts = async () => {
    if (!chatToken) {
      setPushStatus('Please log in first.');
      return;
    }

    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('Push notifications are not supported by this browser.');
      return;
    }

    setPushBusy(true);
    setPushStatus('');

    try {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.');
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      const keyResponse = await fetch(`${API_BASE}/api/push/public-key`);

      if (!keyResponse.ok) {
        throw new Error('Could not retrieve notification public key.');
      }

      const { publicKey } = await keyResponse.json();

      const padding = '='.repeat((4 - publicKey.length % 4) % 4);
      const base64 = (publicKey + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');

      const rawKey = Uint8Array.from(
        atob(base64),
        (character) => character.charCodeAt(0)
      );

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: rawKey as BufferSource,
      });

      const response = await fetch(`${API_BASE}/api/push/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${chatToken}`,
        },
        body: JSON.stringify(subscription),
      });

      if (!response.ok) {
        throw new Error('Could not save notification subscription.');
      }

      setPushStatus('Wicket alerts enabled successfully!');
    } catch (error) {
      setPushStatus(
        error instanceof Error ? error.message : 'Could not enable alerts.'
      );
    } finally {
      setPushBusy(false);
    }
  };


  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [activeTab]);


  useEffect(() => {
    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
    const WS_BASE = API_BASE.replace(/^http/, 'ws') + '/ws?matchId=demo';
    const allBalls = new Map<number, LiveBall>();

    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const mergeBalls = (incoming: LiveBall[]) => {
      incoming.forEach((ball) => allBalls.set(ball.seq, ball));
      const sorted = Array.from(allBalls.values()).sort((a, b) => a.seq - b.seq);

      setDeliveries(sorted.slice(-12).reverse());

      const currentInnings = Math.max(1, ...sorted.map((ball) => ball.innings));
      const inningsBalls = sorted.filter((ball) => ball.innings === currentInnings);
      const runs = inningsBalls.reduce(
        (total, ball) =>
          total + ball.runs +
          (ball.extras === 'wide' || ball.extras === 'noball' ? 1 : 0),
        0
      );
      const wickets = inningsBalls.reduce(
        (total, ball) => total + (ball.wickets ?? 0),
        0
      );
      const legalBalls = inningsBalls.filter(
        (ball) => ball.extras !== 'wide' && ball.extras !== 'noball'
      ).length;

      const updatedScore: LiveScore = {
        runs,
        wickets,
        legalBalls,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      };

      setScore(updatedScore);

      if (sorted.length > 0) {
        const snapshot: SavedScorecard = {
          score: updatedScore,
          deliveries: sorted.slice(-12).reverse(),
          savedAt: new Date().toISOString(),
        };

        try {
          localStorage.setItem(SCORECARD_KEY, JSON.stringify(snapshot));
          setSavedAt(snapshot.savedAt);
        } catch {
          // Live updates continue if local storage is unavailable.
        }
      }
    };

    const updateCommentary = (seq: number, commentary: string) => {
      const existing = allBalls.get(seq);
      if (!existing) return;
      mergeBalls([{ ...existing, commentary }]);
    };

    const connect = () => {
      if (disposed || !navigator.onLine) return;

      if (socket && (
        socket.readyState === WebSocket.CONNECTING ||
        socket.readyState === WebSocket.OPEN
      )) return;

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }

      const lastSeq = allBalls.size
        ? Math.max(...allBalls.keys())
        : -1;

      const ws = new WebSocket(`${WS_BASE}&since=${lastSeq}`);
      socket = ws;

      ws.onopen = () => {
        if (socket !== ws || disposed) {
          ws.close();
          return;
        }
        setConnectionStatus('Connected');
      };

      ws.onmessage = (event) => {
        if (disposed || !navigator.onLine || socket !== ws) return;

        try {
          const message = JSON.parse(event.data);

          if ((message.type === 'scorecard' || message.type === 'ball') && message.scorecard) {
            const card = message.scorecard as PlayerScorecard;
            if (card.seq >= playerSeq.current) {
              playerSeq.current = card.seq;
              setPlayerCard(card);
              try { localStorage.setItem('krikbuzz_player_card_v1', JSON.stringify(card)); } catch { /* Storage may be unavailable. */ }
            }
          }
          if (message.type === 'ball') {
            const ball = message.ball as LiveBall;
            mergeBalls([ball]);

            if (
              ball.wickets > 0 &&
              ball.seq > lastSeq &&
              'serviceWorker' in navigator &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              navigator.serviceWorker.ready
                .then((registration) =>
                  registration.showNotification('WICKET! 🏏', {
                    body: `Wicket in innings ${ball.innings}, over ${ball.overNumber}.${ball.ballNumber}`,
                    icon: '/icon.svg',
                    badge: '/icon.svg',
                    tag: `wicket-${ball.seq}`,
                    data: { url: '/' },
                  })
                )
                .catch((error) => {
                  console.error('Wicket notification failed:', error);
                });
            }
          } else if (message.type === 'commentary') {
            updateCommentary(message.ball.seq, message.ball.commentary);
          }
        } catch (error) {
          console.error('Could not process live match update:', error);
        }
      };

      ws.onerror = () => {
        if (socket === ws) {
          setConnectionStatus('Connection error');
        }
      };

      ws.onclose = () => {
        if (socket !== ws) return;

        socket = null;

        if (disposed) return;

        setConnectionStatus(
          navigator.onLine ? 'Disconnected' : 'Offline'
        );

        if (navigator.onLine) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = undefined;
            connect();
          }, 1500);
        }
      };
    };

    const handleOffline = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }

      const oldSocket = socket;
      socket = null;

      if (oldSocket) {
        oldSocket.onclose = null;
        oldSocket.close();
      }

      setOnline(false);
      setConnectionStatus('Offline');

      const saved = loadSavedScorecard();

      if (saved) {
        setScore(saved.score);
        setDeliveries(saved.deliveries);
        setSavedAt(saved.savedAt);
      }
    };

    const handleOnline = async () => {
      setOnline(true);

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }

      setConnectionStatus('Connecting');

      try {
        const response = await fetch(
          `${API_BASE}/api/matches/demo/balls`,
          { cache: 'no-store' }
        );

        if (!response.ok) {
          throw new Error('Could not refresh match history');
        }

        const data: { balls: LiveBall[] } = await response.json();

        if (disposed) return;

        mergeBalls(data.balls);
      } catch (error) {
        console.error('Could not refresh match history:', error);
      }

      if (!disposed) connect();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    fetch(`${API_BASE}/api/matches/demo/balls`)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load match history');
        return response.json();
      })
      .then((data: { balls: LiveBall[] }) => {
        if (disposed) return;
        mergeBalls(data.balls);
        connect();
      })
      .catch((error) => {
        console.error('Could not load match history:', error);
        connect();
      });

  
  return () => {
      disposed = true;
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('online', handleOnline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  const submitPrediction = async () => {
    if (!chatToken || !selectedBucket) {
      setPredictionError('Please log in before submitting a prediction.');
      return;
    }

    setPredictionBusy(true);
    setPredictionError('');

    try {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
      const currentInnings = Math.max(1, ...deliveries.map((ball) => ball.innings));
      const nextOver =
        Math.floor(score.legalBalls / 6) + 1 +
        (score.legalBalls % 6 === 0 ? 0 : 1);

      const response = await fetch(`${API_BASE}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${chatToken}`,
        },
        body: JSON.stringify({
          innings: currentInnings,
          over: nextOver,
          bucket: selectedBucket,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not submit prediction');

      setPredictionSubmitted(true);
    } catch (error) {
      setPredictionError(error instanceof Error ? error.message : 'Could not submit prediction');
    } finally {
      setPredictionBusy(false);
    }
  };

  useEffect(() => {
    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

    const loadLeaderboard = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/matches/demo/leaderboard`);
        if (!response.ok) throw new Error('Could not load leaderboard');
        const data = await response.json();
        setLeaderboard(data.leaderboard);
      } catch (error) {
        console.error('Leaderboard error:', error);
      }
    };

    loadLeaderboard();
    const timer = setInterval(loadLeaderboard, 5000);
    return () => clearInterval(timer);
  }, []);


  const speakQuestion = () => {
    setVoiceError('');

    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const voiceWindow = window as VoiceWindow;
    const Recognition = voiceWindow.SpeechRecognition
      || voiceWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setVoiceError('Voice input is unsupported here. Try Chrome or Edge, or type your question.');
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        setAskQuestion(transcript.trim().slice(0, 300));
      };

      recognition.onerror = (event) => {
        setListening(false);
        if (event.error === 'aborted') return;
        setVoiceError(
          event.error === 'not-allowed'
            ? 'Microphone permission denied. Allow microphone access or type your question.'
            : 'Voice recognition failed. Please try again or type your question.'
        );
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError('Could not start the microphone.');
    }
  };

  const listenToAnswer = () => {
    setVoiceError('');

    if (!('speechSynthesis' in window)) {
      setVoiceError('Audio playback is unsupported in this browser.');
      return;
    }

    window.speechSynthesis.cancel();

    if (speaking) {
      setSpeaking(false);
      return;
    }

    const speech = new SpeechSynthesisUtterance(askAnswer);
    speech.lang = 'en-IN';
    speech.rate = 0.95;
    speech.onend = () => setSpeaking(false);
    speech.onerror = () => setSpeaking(false);

    setSpeaking(true);
    window.speechSynthesis.speak(speech);
  };

  const askTheMatch = async () => {
    if (!askQuestion.trim()) return;

    setAskFailed(false);
    setAskBusy(true);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
    setAskAnswer('');

    try {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
      const response = await fetch(`${API_BASE}/api/matches/demo/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: askQuestion.trim() }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not get an answer');

      setAskAnswer(data.answer);
    } catch (error) {
      setAskFailed(true);
      setAskAnswer(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setAskBusy(false);
    }
  };

  const sendChatMessage = async () => {
    if (!chatText.trim() || !chatToken) return;

    setChatBusy(true);
    setChatError('');

    try {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
      const response = await fetch(`${API_BASE}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${chatToken}`,
        },
        body: JSON.stringify({ text: chatText.trim() }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not send message');

      setChatText('');
      const history = await fetch(`${API_BASE}/api/matches/demo/chat`);
      if (history.ok) {
        const result = await history.json();
        setChatMessages(result.messages);
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not send message');
    } finally {
      setChatBusy(false);
    }
  };

  const authenticateChat = async (mode: 'login' | 'signup') => {
    setChatBusy(true);
    setChatError('');

    try {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
      const response = await fetch(`${API_BASE}/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: chatEmail,
          password: chatPassword,
          ...(mode === 'signup' ? { name: chatName } : {}),
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Authentication failed');

      localStorage.setItem('krikbuzz_token', data.token);
      setChatToken(data.token);
      setChatPassword('');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Authentication failed');
    } finally {
      setChatBusy(false);
    }
  };

  useEffect(() => {
    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

    const loadChat = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/matches/demo/chat`);
        if (!response.ok) throw new Error('Could not load chat');
        const data = await response.json();
        setChatMessages(data.messages);
      } catch (error) {
        console.error('Chat history error:', error);
      }
    };

    loadChat();
    const timer = setInterval(loadChat, 4000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen bg-[#080d18] text-white">
      <header className="border-b border-white/10 bg-[#0d1423]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-[#07120e]">
              K
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight">
                KRIK<span className="text-emerald-400">BUZZ</span>
              </h1>
              <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-400">
                Live cricket. Every moment.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
            <span
              className={`h-2 w-2 animate-pulse rounded-full ${
                online && connectionStatus === 'Connected'
                  ? 'bg-emerald-400'
                  : 'bg-yellow-400'
              }`}
            />
            {online ? connectionStatus.toUpperCase() : 'OFFLINE'}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">

      <section className="mx-auto mb-5 max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4">
          <div>
            <p className="font-bold text-white">Wicket alerts</p>
            <p className="mt-1 text-xs text-slate-400">
              Get notified when a wicket falls, even in the background.
            </p>
            {pushStatus && (
              <p role="status" className="mt-2 text-xs text-emerald-300">
                {pushStatus}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={enableWicketAlerts}
            disabled={pushBusy || !chatToken}
            className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-40"
          >
            {pushBusy ? 'Enabling...' : 'Enable Wicket Alerts'}
          </button>
        </div>
      </section>

        {(!online || connectionStatus !== 'Connected') && (
          <div role="status" className="my-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
            <p className="font-bold">
              {!online ? 'Offline mode' : 'Live connection unavailable'}
            </p>
            <p className="mt-1">
              {savedAt
                ? `Showing saved scorecard. Last saved: ${new Date(savedAt).toLocaleString()}`
                : 'No saved scorecard yet. Connect to the internet to load match data.'}
            </p>
          </div>
        )}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
              Match centre
            </p>
            <h2 className="mt-1 text-2xl font-black sm:text-3xl">
              The action, live.
            </h2>
          </div>
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
            International · Demo match
          </span>
        </div>

        <section className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#17283a] to-[#101827] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 sm:px-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                {playerCard ? `${playerCard.battingTeam} batting · ${playerCard.bowlingTeam} bowling` : 'India vs Australia'}
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Demo innings · Live scoreboard
              </p>
            </div>
            <span className="rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300">
              {online && connectionStatus === 'Connected' ? '● LIVE DEMO' : '● SAVED SCORECARD'}
            </span>
          </div>

          <div className="grid gap-8 px-5 py-7 sm:grid-cols-[1fr_auto] sm:items-center sm:px-8 sm:py-9">
            <div>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <span className="text-6xl font-black tracking-tight sm:text-7xl">
                  {score.runs}
                  <span className="text-3xl text-slate-400">
                    /{score.wickets}
                  </span>
                </span>
                <span className="pb-2 text-sm text-slate-400">
                  {score.overs} overs
                </span>
              </div>

              <p className="mt-3 text-sm text-slate-300">
                {online && connectionStatus === 'Connected' ? 'Live demo score · Updates with every delivery' : 'Last available score · Live updates unavailable'}
              </p>

              <div className="mt-5 flex flex-wrap gap-5 text-sm">
                <div>
                  <span className="text-slate-400">Run rate</span>
                  <p className="mt-1 font-bold">
                    {score.legalBalls > 0
                      ? (score.runs / (score.legalBalls / 6)).toFixed(2)
                      : '0.00'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Total balls</span>
                  <p className="mt-1 font-bold">{score.legalBalls}</p>
                </div>
                <div>
                  <span className="text-slate-400">Wickets</span>
                  <p className="mt-1 font-bold">{score.wickets}</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/20 p-5 sm:min-w-56">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Match status
              </p>
              <div className="mt-4 text-sm">
                <p className="font-semibold text-emerald-300">
                  {online ? connectionStatus : 'Offline'}
                </p>
                <p className="mt-2 text-slate-400">
                  Match ID: demo
                </p>
                <p className="mt-2 text-slate-400">
                  Live delivery simulator
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-black/15 px-5 py-4 sm:px-8">
            <span className="mr-2 text-xs font-semibold text-slate-400">
              RECENT BALLS
            </span>

            {deliveries.slice(0, 6).reverse().map((ball) => (
              <span
                key={ball.seq}
                className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-black ${
                  ball.runs === 4 || ball.runs === 6
                    ? 'bg-emerald-400 text-slate-950'
                    : ball.wickets > 0
                      ? 'bg-red-500 text-white'
                      : 'bg-white/10 text-white'
                }`}
              >
                {ball.wickets > 0 ? 'W' : ball.runs}
              </span>
            ))}

            <span className="ml-auto text-sm font-bold text-emerald-300">
              {deliveries.length > 0
                ? `${deliveries.slice(0, 6).reduce((total, ball) => total + ball.runs, 0)} recent runs`
                : 'Waiting for first ball'}
            </span>
          </div>
        </section>

        <nav aria-label="Match navigation" className="my-6 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
          {tabs.map((tab) => (
            <button
              key={tab} aria-pressed={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === tab
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>




        {activeTab === 'Overview' && <div className="mb-6"><PlayerScorecardView card={playerCard} /></div>}

        {activeTab === 'Overview' && (
          <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
            <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black">Ball-by-ball</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Recent live deliveries
                  </p>
                </div>
                <span className="text-xs font-bold text-emerald-400">
                  LIVE INNINGS
                </span>
              </div>

              <div className="space-y-3">
                {deliveries.length === 0 ? (
                  <p className="rounded-xl bg-white/[0.04] p-4 text-sm text-slate-400">
                    Waiting for live deliveries from the server...
                  </p>
                ) : (
                  deliveries.map((ball) => (
                    <div
                      key={ball.seq}
                      className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3"
                    >
                      <span className="w-10 text-xs font-bold text-slate-400">
                        {ball.overNumber}.{ball.ballNumber}
                      </span>

                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${
                          ball.wickets > 0
                            ? 'bg-red-500 text-white'
                            : ball.runs === 4 || ball.runs === 6
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-white/10 text-white'
                        }`}
                      >
                        {ball.wickets > 0 ? 'W' : ball.runs}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">
                          {ball.wickets > 0
                            ? 'WICKET!'
                            : ball.runs === 4
                              ? 'FOUR!'
                              : ball.runs === 6
                                ? 'SIX!'
                                : ball.runs === 0
                                  ? 'DOT BALL'
                                  : `${ball.runs} run${ball.runs === 1 ? '' : 's'}`}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          Delivery sequence #{ball.seq}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">
                          {ball.commentary || 'AI commentary not yet available'}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-6">
              <h3 className="text-lg font-black">Match pulse</h3>
              <button
                onClick={async () => {
                  if ('Notification' in window) {
                    await Notification.requestPermission();
                  }
                }}
                className="mt-3 rounded-lg bg-emerald-400 px-4 py-2 font-bold text-slate-950"
              >
                Enable wicket alerts
              </button>
              <p className="mt-1 text-xs text-slate-400">
                A quick look at the live demo
              </p>

              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-xs text-slate-400">Total deliveries</p>
                  <p className="mt-1 text-2xl font-black">
                    {score.legalBalls}
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-xs text-slate-400">Boundaries in recent feed</p>
                  <p className="mt-1 text-2xl font-black">
                    {deliveries.filter(
                      (ball) => ball.runs === 4 || ball.runs === 6,
                    ).length}
                    <span className="text-sm font-medium text-slate-400">
                      {' '}fours & sixes
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-emerald-400/10 p-4">
                  <p className="text-xs font-bold text-emerald-300">
                    Live match insight
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-200">
                    The score and delivery feed are being received directly
                    from the backend WebSocket simulator.
                  </p>
                  <p className="mt-2 text-[10px] text-slate-500">
                    Live simulator data, not an AI-generated response.
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'Predictions' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Predict the next over</h3>
            <p className="mt-2 text-sm text-slate-400">
              How many runs will the team score in the next over?
            </p>

            <div className="mt-6 grid grid-cols-3 gap-3">
              {['0-5', '6-10', '11+'].map((bucket) => (
                <button
                  key={bucket} aria-pressed={selectedBucket === bucket}
                  onClick={() => {
                    setSelectedBucket(bucket);
                    setPredictionSubmitted(false);
                  }}
                  className={`focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl border p-4 text-center font-black transition ${
                    selectedBucket === bucket
                      ? 'border-emerald-400 bg-emerald-400/15 text-emerald-300'
                      : 'border-white/10 bg-white/5 text-white hover:border-white/30'
                  }`}
                >
                  {bucket}
                </button>
              ))}
            </div>

            <button
              disabled={!selectedBucket || predictionBusy || !chatToken}
              onClick={submitPrediction}
              className="focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 mt-5 w-full rounded-xl bg-emerald-400 px-5 py-3 font-black text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              {predictionBusy ? 'Submitting...' : 'Submit prediction'}
            </button>

            {predictionError && (
              <p role="alert" className="mt-4 text-sm font-semibold text-red-400">
                {predictionError}
              </p>
            )}

            {predictionSubmitted && (
              <p role="status" className="mt-4 text-sm font-semibold text-emerald-300">
                Prediction submitted successfully: {selectedBucket} runs.
              </p>
            )}
          </section>
        )}

        {activeTab === 'Leaderboard' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Fan leaderboard</h3>
            <p className="mt-1 text-sm text-slate-400">Live rankings from real predictions</p>

            {leaderboard.length === 0 ? (
              <p className="mt-5 text-sm text-slate-400">
                No points yet. Make a prediction and earn points!
              </p>
            ) : (
              leaderboard.map((entry) => (
                <div
                  key={entry.userId}
                  className="mt-4 flex items-center justify-between rounded-xl bg-white/[0.04] p-4"
                >
                  <span className="font-bold">
                    <span className="mr-3 text-emerald-400">
                      #{entry.rank}
                    </span>
                    {entry.name}
                  </span>
                  <strong>{entry.points} pts</strong>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === 'Fan Chat' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Fan chat</h3>
            <p className="mt-1 text-sm text-slate-400">
              Chat with other cricket fans
            </p>

            {!chatToken ? (
              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <h4 className="font-bold">Join the conversation</h4>
                <input
                  aria-label="Your name" value={chatName}
                  onChange={(e) => setChatName(e.target.value)}
                  placeholder="Your name (for signup)"
                  className="mt-3 w-full rounded-lg border border-white/10 bg-[#080d18] px-4 py-3 text-sm text-white"
                />
                <input
                  type="email"
                  aria-label="Email address" value={chatEmail}
                  onChange={(e) => setChatEmail(e.target.value)}
                  placeholder="Email address"
                  className="mt-3 w-full rounded-lg border border-white/10 bg-[#080d18] px-4 py-3 text-sm text-white"
                />
                <input
                  type="password"
                  aria-label="Password" value={chatPassword}
                  onChange={(e) => setChatPassword(e.target.value)}
                  placeholder="Password (at least 8 characters)"
                  className="mt-3 w-full rounded-lg border border-white/10 bg-[#080d18] px-4 py-3 text-sm text-white"
                />
                {chatError && (
                  <p role="alert" className="mt-3 text-sm text-red-400">{chatError}</p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    onClick={() => authenticateChat('login')}
                    disabled={chatBusy || !chatEmail || !chatPassword}
                    className="rounded-lg bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07120e] disabled:opacity-50"
                  >
                    Log in
                  </button>
                  <button
                    onClick={() => authenticateChat('signup')}
                    disabled={chatBusy || !chatName || !chatEmail || !chatPassword}
                    className="rounded-lg border border-white/15 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
                  >
                    Sign up
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex items-center justify-between rounded-xl bg-emerald-400/10 p-4">
                <p className="text-sm text-emerald-300">You're logged in and ready to chat.</p>
                <button
                  onClick={() => {
                    localStorage.removeItem('krikbuzz_token');
                    setChatToken('');
                  }}
                  className="text-sm font-bold text-slate-300 underline"
                >
                  Log out
                </button>
              </div>
            )}

            <div className="mt-5 space-y-3">
              {chatMessages.length === 0 ? (
                <p className="text-sm text-slate-400">No messages yet. Be the first to join the conversation!</p>
              ) : (
                chatMessages.map((message) => (
                  <p key={message.id} className="rounded-xl bg-white/[0.05] p-4 text-sm">
                    <strong className="text-emerald-300">{message.user.name}:</strong>{' '}
                    {message.text}
                    <span className="mt-2 block text-xs text-slate-500">
                      {new Date(message.createdAt).toLocaleTimeString()}
                    </span>
                  </p>
                ))
              )}
            </div>
            {chatToken && (
              <div className="mt-5">
                <textarea
                  aria-label="Write a fan chat message" value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Write a message to cricket fans..."
                  maxLength={500}
                  rows={3}
                  className="w-full rounded-xl border border-white/10 bg-[#080d18] p-4 text-sm text-white outline-none focus:border-emerald-400"
                />
                {chatError && (
                  <p role="alert" className="mt-2 text-sm text-red-400">{chatError}</p>
                )}
                <button
                  onClick={sendChatMessage}
                  disabled={chatBusy || !chatText.trim()}
                  className="focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 mt-3 rounded-lg bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07120e] disabled:opacity-50"
                >
                  {chatBusy ? 'Sending...' : 'Send message'}
                </button>
              </div>
            )}

          </section>
        )}

        {activeTab === 'Ask the Match' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Ask the Match</h3>
            <p className="mt-1 text-sm text-slate-400">
              Ask questions about the live match using recorded match data.
            </p>

            <textarea
              aria-label="Ask a question about the match" value={askQuestion}
              onChange={(e) => setAskQuestion(e.target.value)}
              placeholder="Example: What is the current score?"
              maxLength={300}
              rows={3}
              className="mt-5 w-full rounded-xl border border-white/10 bg-[#080d18] p-4 text-sm text-white outline-none focus:border-emerald-400"
            />

            <button
              onClick={askTheMatch}
              disabled={askBusy || listening || askQuestion.trim().length < 3}
              className="focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 mt-3 rounded-lg bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07120e] disabled:opacity-50"
            >
              {askBusy ? 'Thinking...' : 'Ask the Match'}
            </button>


            <button
              type="button"
              onClick={speakQuestion}
              disabled={askBusy}
              aria-pressed={listening}
              className="mt-3 ml-2 rounded-lg border border-emerald-400/40 px-4 py-3 text-sm font-bold text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50"
            >
              {listening ? 'Stop listening' : 'Speak question'}
            </button>

            {listening && (
              <p role="status" className="mt-2 text-sm text-emerald-300">
                Listening... speak your match question.
              </p>
            )}

            {voiceError && (
              <p role="alert" className="mt-2 text-sm text-red-300">
                {voiceError}
              </p>
            )}

            {askAnswer && (
              <div className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-4">
                <h4 className="font-bold text-emerald-300">Match answer</h4>
                <p role="status" className="mt-2 text-sm text-slate-200">{askAnswer}</p>
                {!askFailed && (
                  <button
                    type="button"
                    onClick={listenToAnswer}
                    aria-pressed={speaking}
                    className="mt-3 rounded-lg border border-emerald-400/40 px-4 py-2 text-sm font-bold text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    {speaking ? 'Stop audio' : 'Listen to answer'}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        <footer className="py-8 text-center text-xs text-slate-500">
          KRIKBUZZ LIVE · Built for cricket fans · Live simulator data
        </footer>
      </main>
    </div>
  );
}

export default App;
