"use client";
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import ColorScale from "~/components/ColorScale";
import FeatureMap from "~/components/FeatureMap";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import Waveform from "~/components/Waveform";

interface prediction {
  class: string;
  confidence: number;
}

interface LayerData {
  shape: number[];
  values: number[][];
}

type VisualizationData = Record<string, LayerData>;

interface waveformData {
  values: number[];
  sample_rate: number;
  duration: number;
}

interface ApiResponse {
  predictions: prediction[];
  visualization: VisualizationData;
  input_spectrogram: LayerData;
  waveform: waveformData;
}

// ----------------------
// Helpers (unchanged)
// ----------------------
function splitLayers(visualization: VisualizationData) {
  const main: [string, LayerData][] = [];
  const internals: Record<string, [string, LayerData][]> = {};
  for (const [name, data] of Object.entries(visualization))
    if (!name.includes(".")) {
      main.push([name, data]);
    } else {
      const [parent] = name.split(".");
      if (parent === undefined) continue;

      internals[parent] ??= [];
      internals[parent].push([name, data]);
    }

  return { main, internals };
}

const ESC50_EMOJI_MAP: Record<string, string> = {
  dog: "🐕",
  rain: "🌧️",
  crying_baby: "👶",
  door_wood_knock: "🚪",
  helicopter: "🚁",
  rooster: "🐓",
  sea_waves: "🌊",
  sneezing: "🤧",
  mouse_click: "🖱️",
  chainsaw: "🪚",
  pig: "🐷",
  crackling_fire: "🔥",
  clapping: "👏",
  keyboard_typing: "⌨️",
  siren: "🚨",
  cow: "🐄",
  crickets: "🦗",
  breathing: "💨",
  door_wood_creaks: "🚪",
  car_horn: "📯",
  frog: "🐸",
  chirping_birds: "🐦",
  coughing: "😷",
  can_opening: "🥫",
  engine: "🚗",
  cat: "🐱",
  water_drops: "💧",
  footsteps: "👣",
  washing_machine: "🧺",
  train: "🚂",
  hen: "🐔",
  wind: "💨",
  laughing: "😂",
  vacuum_cleaner: "🧹",
  church_bells: "🔔",
  insects: "🦟",
  pouring_water: "🚰",
  brushing_teeth: "🪥",
  clock_alarm: "⏰",
  airplane: "✈️",
  sheep: "🐑",
  toilet_flush: "🚽",
  snoring: "😴",
  clock_tick: "⏱️",
  fireworks: "🎆",
  crow: "🐦‍⬛",
  thunderstorm: "⛈️",
  drinking_sipping: "🥤",
  glass_breaking: "🔨",
  hand_saw: "🪚",
};

const getEmojiForClass = (className: string): string => {
  return ESC50_EMOJI_MAP[className] ?? "🔊";
};

const CLASSES = Object.keys(ESC50_EMOJI_MAP);

// ----------------------
// Gamification helpers (unchanged)
// ----------------------
const STORAGE_KEY = "audio_cnn_game_state_v1";
const XP_PER_LEVEL = 200;

type HistoryItem = { ts: number; topClass: string; confidence: number };
type FeedbackItem = { ts: number; rating: number; correct: boolean; topClass: string; conf: number };

type GameState = {
  xp: number;
  level: number;
  streak: number;
  lastUploadDate: string | null;
  uploadsCount: number;
  classesCollected: string[];
  achievementsUnlocked: string[];
  history: HistoryItem[];
  feedback: FeedbackItem[];
  lastConfidence?: number;
  lastDuration?: number;
  lastUploadAt?: number;
};

const defaultGameState: GameState = {
  xp: 0,
  level: 1,
  streak: 0,
  lastUploadDate: null,
  uploadsCount: 0,
  classesCollected: [],
  achievementsUnlocked: [],
  history: [],
  feedback: [],
};

const dateKey = (d = new Date()) =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const diffDays = (a: string, b: string) => {
  const da = new Date(a);
  const db = new Date(b);
  return Math.floor(
    (Date.UTC(da.getFullYear(), da.getMonth(), da.getDate()) -
      Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())) /
      (1000 * 60 * 60 * 24)
  );
};

  const loadGameState = (): GameState => {
    if (typeof window === "undefined") return defaultGameState;

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultGameState;

      // Tell TS what shape we EXPECT
      const parsed = JSON.parse(raw) as Partial<GameState>;

      // Merge safely
      return { ...defaultGameState, ...parsed };
    } catch {
      return defaultGameState;
    }
  };


const saveGameState = (s: GameState) => {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
};

type Achievement = {
  id: string;
  title: string;
  description: string;
  icon: string;
  points: number;
  condition: (gs: GameState) => boolean;
};

const ACHIEVEMENTS: Achievement[] = [
  { id: "first", title: "First Upload", description: "Make your first prediction", icon: "🎉", points: 50, condition: (gs) => gs.uploadsCount >= 1 },
  { id: "conf80", title: "Confident", description: "Top guess ≥ 80%", icon: "💪", points: 25, condition: (gs) => (gs.lastConfidence ?? 0) >= 0.8 },
  { id: "conf95", title: "Sharpshooter", description: "Top guess ≥ 95%", icon: "🎯", points: 50, condition: (gs) => (gs.lastConfidence ?? 0) >= 0.95 },
  { id: "collect5", title: "Collector I", description: "Discover 5 categories", icon: "🗂️", points: 40, condition: (gs) => gs.classesCollected.length >= 5 },
  { id: "collect10", title: "Collector II", description: "Discover 10 categories", icon: "📚", points: 80, condition: (gs) => gs.classesCollected.length >= 10 },
  { id: "long", title: "Long Wave", description: "Upload ≥ 4s audio", icon: "📏", points: 20, condition: (gs) => (gs.lastDuration ?? 0) >= 4 },
  { id: "nightowl", title: "Night Owl", description: "Upload between 12–5am", icon: "🦉", points: 30, condition: (gs) => { if (!gs.lastUploadAt) return false; const hour = new Date(gs.lastUploadAt).getHours(); return hour >= 0 && hour <= 5; } },
  { id: "streak3", title: "On a Roll", description: "3-day streak", icon: "🔥", points: 75, condition: (gs) => gs.streak >= 3 },
  { id: "streak7", title: "Weekly Warrior", description: "7-day streak", icon: "🏆", points: 150, condition: (gs) => gs.streak >= 7 },
];

const levelForXp = (xp: number) => Math.floor(xp / XP_PER_LEVEL) + 1;
const xpIntoLevel = (xp: number) => xp % XP_PER_LEVEL;

// ----------------------
// New: Browser audio -> WAV helpers
// ----------------------
const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1] ?? "";
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Downmix to mono and encode 16-bit PCM WAV
function audioBufferToWav(ab: AudioBuffer): ArrayBuffer {
  const numSamples = ab.length;
  const sampleRate = ab.sampleRate;
  const channelData = Array.from({ length: ab.numberOfChannels }, (_, i) =>
    ab.getChannelData(i)
  );

  // Downmix to mono
  const mono = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    let sum = 0;

    for (const ch of channelData) {
      sum += ch?.[i] ?? 0;
    }

    mono[i] = sum / channelData.length;
  }


  const bytesPerSample = 2;
  const blockAlign = 1 * bytesPerSample;
  const buffer = new ArrayBuffer(44 + numSamples * bytesPerSample);
  const view = new DataView(buffer);

  let offset = 0;
  const writeString = (s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    offset += s.length;
  };
  const writeUint32 = (v: number) => { view.setUint32(offset, v, true); offset += 4; };
  const writeUint16 = (v: number) => { view.setUint16(offset, v, true); offset += 2; };

  // RIFF header
  writeString("RIFF");
  writeUint32(36 + numSamples * bytesPerSample);
  writeString("WAVE");
  // fmt chunk
  writeString("fmt ");
  writeUint32(16); // PCM
  writeUint16(1); // PCM format
  writeUint16(1); // channels
  writeUint32(sampleRate);
  writeUint32(sampleRate * blockAlign);
  writeUint16(blockAlign);
  writeUint16(16); // bits per sample
  // data chunk
  writeString("data");
  writeUint32(numSamples * bytesPerSample);

  // PCM samples
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, mono[i] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }


  return buffer;
}

async function fileToBase64Wav(file: File): Promise<string> {
  const isWav =
    file.type.includes("wav") ||
    file.name.toLowerCase().endsWith(".wav") ||
    file.type === "audio/wave" ||
    file.type === "audio/x-wav";

  if (isWav) {
    return await blobToBase64(file);
  }

  // Decode any audio -> AudioBuffer -> WAV -> base64
  const AudioCtx: typeof AudioContext =
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!;

  const ctx = new AudioCtx();

  const arrayBuf = await file.arrayBuffer();
  const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0)); // already returns AudioBuffer

  const wavArrayBuffer = audioBufferToWav(audioBuf);
  const wavBlob = new Blob([wavArrayBuffer], { type: "audio/wav" });

  const base64 = await blobToBase64(wavBlob);

  await ctx.close?.();

  return base64;

  }

// ----------------------
// Page
// ----------------------
export default function HomePage() {
  const [vizData, setVizData] = useState<ApiResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  // Gamification
  const [game, setGame] = useState<GameState>(defaultGameState);
  const [xpGain, setXpGain] = useState<number>(0);
  const [levelUp, setLevelUp] = useState<boolean>(false);

  // Feedback UI
  const [rating, setRating] = useState<number>(0);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(false);

  useEffect(() => {
    setGame(loadGameState());
  }, []);

  // Reset feedback on new prediction
  useEffect(() => {
    setRating(0);
    setIsCorrect(null);
    setFeedbackSubmitted(false);
  }, [vizData?.waveform?.values]);

  const processAfterPrediction = (data: ApiResponse) => {
    const now = new Date();
    const todayKey = dateKey(now);
    const top1 = data.predictions?.[0];
    const topClass = top1?.class ?? "unknown";
    const topConf = top1?.confidence ?? 0;
    const duration = data.waveform?.duration ?? 0;

    setGame((prev) => {
      // Streak
      let streak = prev.streak;
      if (!prev.lastUploadDate) {
        streak = 1;
      } else {
        const gap = diffDays(todayKey, prev.lastUploadDate);
        if (gap === 0) {
          // same day - keep streak
        } else if (gap === 1) {
          streak = prev.streak + 1;
        } else if (gap > 1) {
          streak = 1;
        }
      }

      // Collection
      const already = new Set(prev.classesCollected);
      const isNewClass = !already.has(topClass);
      if (isNewClass && topClass !== "unknown") {
        already.add(topClass);
      }

      // XP calculation
      let gained =
        Math.round((topConf || 0) * 100) + // base: up to 100
        (isNewClass ? 50 : 0) + // new class bonus
        (duration >= 4 ? 10 : 0); // long audio bonus
      const hour = now.getHours();
      if (hour >= 0 && hour <= 5) gained += 10; // night owl bonus

      const newUploadsCount = prev.uploadsCount + 1;
      const totalXp = prev.xp + gained;
      const oldLevel = levelForXp(prev.xp);
      const newLevel = levelForXp(totalXp);

      // Achievements
      const temp: GameState = {
        ...prev,
        xp: totalXp,
        level: newLevel,
        streak,
        lastUploadDate: todayKey,
        uploadsCount: newUploadsCount,
        classesCollected: Array.from(already),
        lastConfidence: topConf,
        lastDuration: duration,
        lastUploadAt: now.getTime(),
        history: [
          { ts: now.getTime(), topClass, confidence: topConf },
          ...prev.history,
        ].slice(0, 10),
        feedback: prev.feedback ?? [],
      };

      const unlockedNow = ACHIEVEMENTS.filter(
        (a) => !prev.achievementsUnlocked.includes(a.id) && a.condition(temp)
      ).map((a) => a.id);

      // Add XP for newly unlocked achievements
      const bonusFromAchievements = ACHIEVEMENTS.filter((a) =>
        unlockedNow.includes(a.id)
      ).reduce((sum, a) => sum + a.points, 0);

      const finalXp = temp.xp + bonusFromAchievements;
      const finalLevel = levelForXp(finalXp);

      const finalState: GameState = {
        ...temp,
        xp: finalXp,
        level: finalLevel,
        achievementsUnlocked: [...prev.achievementsUnlocked, ...unlockedNow],
      };

      saveGameState(finalState);
      setXpGain(gained + bonusFromAchievements);
      setLevelUp(finalLevel > oldLevel);

      return finalState;
    });
  };

  // Accept any audio; convert to WAV base64 before sending
  const handleFileSelected = async (file: File) => {
    if (!file) return;
    setFilename(file.name);
    setAudioUrl(URL.createObjectURL(file));
    setIsLoading(true);
    setError(null);
    setVizData(null);

    try {
      const base64Wav = await fileToBase64Wav(file);
      const response = await fetch(
        "https://halulabs-audio-cnn-api.hf.space/inference",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio_data: base64Wav }),
        }
      );
      if (!response.ok) {
        throw new Error(`API error ${response.statusText}`);
      }
      const data = (await response.json()) as ApiResponse;
      setVizData(data);
      processAfterPrediction(data);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

    const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Await the async function
    await handleFileSelected(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    // Await the async function
    await handleFileSelected(file);
  };


  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const { main, internals } = vizData
    ? splitLayers(vizData.visualization)
    : { main: [], internals: {} };

  const xpProgress = useMemo(
    () => Math.min(100, (xpIntoLevel(game.xp) / XP_PER_LEVEL) * 100),
    [game.xp]
  );

  const unlockedSet = useMemo(() => new Set(game.achievementsUnlocked), [game.achievementsUnlocked]);

  const collectionProgress = useMemo(
    () => Math.round((game.classesCollected.length / CLASSES.length) * 100),
    [game.classesCollected.length]
  );

  const top1 = vizData?.predictions?.[0];
  const top1Pct = Math.round(((top1?.confidence ?? 0) * 100) || 0);
  const ringAngle = (top1Pct / 100) * 360;

  const submitFeedback = () => {
    if (!vizData) return;
    const fb: FeedbackItem = {
      ts: game.history[0]?.ts ?? Date.now(),
      rating,
      correct: isCorrect ?? false,
      topClass: top1?.class ?? "unknown",
      conf: top1?.confidence ?? 0,
    };
    setGame((prev) => {
      const next = {
        ...prev,
        feedback: [fb, ...(prev.feedback ?? [])].slice(0, 50),
      };
      saveGameState(next);
      return next;
    });
    setFeedbackSubmitted(true);
  };

  return (
    <main className="min-h-screen relative bg-[radial-gradient(1200px_600px_at_0%_0%,#eef2ff_0%,transparent_50%),radial-gradient(1000px_500px_at_100%_100%,#ffe4e6_0%,transparent_45%)] p-6">
      {/* Decorative gradient mesh */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-indigo-400/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-rose-400/10 blur-3xl" />
      </div>

      <div className="mx-auto max-w-7xl space-y-8">
        {/* Header / Hero */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="rounded-2xl border border-stone-200 bg-white/70 p-6 shadow-sm backdrop-blur-md"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
                <span className="bg-gradient-to-r from-stone-900 via-indigo-700 to-stone-900 bg-clip-text text-transparent">
                  Sonic explorer
                </span>
              </h1>
              <p className="mt-2 text-stone-700">
                Upload a sound, watch the AI guess what it is, and explore how it “hears” through visualizations and a bit of gamified learning.
              </p>

              {/* Supported categories (scrollable chips) */}
              <div className="mt-4">
                <div className="text-xs uppercase text-stone-500 mb-2">
                  Supported categories
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {CLASSES.map((c) => (
                    <div
                      key={c}
                      className="whitespace-nowrap rounded-full border border-stone-200 bg-white/70 px-2.5 py-1 text-xs text-stone-700"
                      title={c.replaceAll("_", " ")}
                    >
                      <span className="mr-1">{getEmojiForClass(c)}</span>
                      {c.replaceAll("_", " ")}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Scoreboard */}
            <motion.div
              whileHover={{ scale: 1.02 }}
              className="grid w-full max-w-md grid-cols-3 gap-3 rounded-xl border bg-white/60 p-3 text-center"
            >
              <div className="rounded-lg border bg-white/60 px-4 py-2">
                <div className="text-xs uppercase text-stone-500">Level</div>
                <div className="text-xl font-semibold">{game.level}</div>
              </div>
              <div className="rounded-lg border bg-white/60 px-4 py-2">
                <div className="text-xs uppercase text-stone-500">Streak</div>
                <div className="text-xl font-semibold">{game.streak}🔥</div>
              </div>
              <div className="rounded-lg border bg-white/60 px-4 py-2">
                <div className="text-xs uppercase text-stone-500">Uploads</div>
                <div className="text-xl font-semibold">{game.uploadsCount}</div>
              </div>

              <div className="col-span-3">
                <div className="mt-3 flex items-center justify-between text-xs text-stone-600">
                  <span>XP</span>
                  <span>
                    {xpIntoLevel(game.xp)} / {XP_PER_LEVEL}
                  </span>
                </div>
                <Progress value={Math.max(0, xpProgress)} className="h-2" />
                <AnimatePresence>
                  {xpGain > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="mt-1 text-right text-xs text-emerald-600"
                    >
                      +{xpGain} XP {levelUp ? "• Level Up! 🎉" : ""}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </motion.div>

        {/* Upload Zone */}
        <motion.div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, duration: 0.5 }}
          className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition-all
            ${isLoading ? "border-stone-300 bg-white/60" : "border-stone-300 bg-white/70 hover:border-stone-400"}
            backdrop-blur-md`}
        >
          <input
            type="file"
            accept="audio/*"
            id="file-upload"
            onChange={handleFileChange}
            disabled={isLoading}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
          />
          <motion.div whileHover={{ scale: 1.01 }} className="flex flex-col items-center gap-4">
            <div className="text-5xl">🎧</div>
            <div className="text-lg text-stone-800">
              Drag & drop an audio file or click to choose
            </div>
            <div className="text-sm text-stone-500">
              WAV recommended for best accuracy. MP3, M4A, WEBM, OGG also work.
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button disabled={isLoading} variant="outline" size="lg">
                {isLoading ? "Analyzing..." : "Choose File"}
              </Button>
            </div>


            {filename && (
              <Badge variant="secondary" className="bg-stone-200 text-stone-700">
                {filename}
              </Badge>
            )}
          </motion.div>
        </motion.div>
        {/* Suggest a free source for sounds */}
        <div className="mt-1 flex flex-col items-center text-center">
          <span className="text-xs text-stone-600">
            Don’t have an audio file?
            <a
              href="https://mixkit.co/free-sound-effects"
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 text-indigo-600 underline underline-offset-2 hover:text-indigo-700"
            >
              Browse free sound effects on Mixkit ↗
            </a>
          </span>
          <span className="mt-1 text-[11px] text-stone-500">
            Helpful searches: “dog”, “rain”, “alarm”
          </span>
        </div>

        {error && (
          <Card className="mb-2 border-red-200 bg-red-50">
            <CardContent>
              <p className="text-red-600">Error: {error}</p>
            </CardContent>
          </Card>
        )}

        {/* Results + Insights */}
        {vizData && (
          <div className="space-y-8">
            {/* Top Predictions */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="border-stone-200 bg-white/70 backdrop-blur">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      AI Guess <span>🔎</span>
                    </span>
                    <div className="text-xs text-stone-500">
                      Upload another sound to keep exploring
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  <motion.div
                    whileHover={{ y: -2 }}
                    className="col-span-1 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium text-stone-800">Top guess</div>
                      <Badge variant="default">{top1Pct}%</Badge>
                    </div>
                    <div className="mt-3 flex items-center gap-4">
                      <div
                        className="relative h-24 w-24 shrink-0 rounded-full"
                        style={{ background: `conic-gradient(#10b981 ${ringAngle}deg, #e5e7eb 0deg)` }}
                      >
                        <div className="absolute inset-1 rounded-full bg-white/90 flex items-center justify-center text-lg font-semibold text-stone-800">
                          {top1Pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-3xl">{getEmojiForClass(top1?.class ?? "")}</div>
                        <div className="mt-1 text-lg font-medium text-stone-900">
                          {(top1?.class ?? "").replaceAll("_", " ")}
                        </div>
                      </div>
                    </div>
                    {audioUrl && (
                      <div className="mt-4">
                        <audio src={audioUrl} controls className="w-full rounded-lg border bg-white/70 p-2" />
                      </div>
                    )}
                  </motion.div>

                  <div className="col-span-1 lg:col-span-2">
                    <div className="space-y-3">
                      {vizData.predictions.slice(0, 3).map((pred, i) => (
                        <motion.div
                          key={pred.class}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.05 }}
                          whileHover={{ scale: 1.01 }}
                          className={`rounded-xl border p-3 ${
                            i === 0 ? "border-emerald-200 bg-emerald-50/50" : "border-stone-200 bg-white/60"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="text-md font-medium text-stone-800">
                              {getEmojiForClass(pred.class)} <span>{pred.class.replaceAll("_", " ")}</span>
                            </div>
                            <Badge variant={i === 0 ? "default" : "secondary"}>
                              {(pred.confidence * 100).toFixed(1)}%
                            </Badge>
                          </div>
                          <Progress value={pred.confidence * 100} className="mt-2 h-2" />
                        </motion.div>
                      ))}
                    </div>

                    {/* Feedback: Rate the guess */}
                    <div className="mt-6 rounded-xl border border-stone-200 bg-white/60 p-4">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-medium text-stone-800">How did SonicExplorer do?</div>
                        {feedbackSubmitted && <Badge variant="default">Thanks for the rating! 💛</Badge>}
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <div className="text-xs text-stone-600 mb-1">Rate the guess</div>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <button
                                key={n}
                                onClick={() => setRating(n)}
                                className={`h-8 w-8 rounded-full border transition ${
                                  n <= rating ? "border-amber-300 bg-amber-100" : "border-stone-200 bg-white"
                                }`}
                              >
                                <span className="text-lg">{n <= rating ? "⭐" : "☆"}</span>
                              </button>
                            ))}
                            <div className="ml-2 text-xs text-stone-600">
                              {rating > 0 ? `${rating}/5` : "Tap to rate"}
                            </div>
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-stone-600 mb-1">Was this right?</div>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant={isCorrect === true ? "default" : "outline"}
                              onClick={() => setIsCorrect(true)}
                              className="flex-1"
                            >
                              ✅ Yes
                            </Button>
                            <Button
                              type="button"
                              variant={isCorrect === false ? "default" : "outline"}
                              onClick={() => setIsCorrect(false)}
                              className="flex-1"
                            >
                              ❌ No
                            </Button>
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 text-right">
                        <Button onClick={submitFeedback} disabled={feedbackSubmitted || rating === 0 || isCorrect === null}>
                          Submit rating
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Spectrogram + Waveform */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <motion.div whileHover={{ y: -2 }}>
                <Card className="border-stone-200 bg-white/70 backdrop-blur">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2">
                      <span>Spectrogram</span> <span>🌈</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <FeatureMap
                      data={vizData.input_spectrogram.values}
                      title={`${vizData.input_spectrogram.shape.join(" x ")}`}
                      spectrogram
                    />
                    <div className="mt-5 flex justify-end">
                      <ColorScale width={200} height={16} min={-1} max={1} />
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              <motion.div whileHover={{ y: -2 }}>
                <Card className="border-stone-200 bg-white/70 backdrop-blur">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2">
                      <span>Waveform</span> <span>📉</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Waveform
                      data={vizData.waveform.values}
                      title={`${vizData.waveform.duration.toFixed(2)}s • ${vizData.waveform.sample_rate} Hz`}
                    />
                    <div className="mt-2 text-right text-xs text-stone-500">
                      Try different sounds to see how the visuals change.
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            </motion.div>

            {/* Model Internals */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="border-stone-200 bg-white/70 backdrop-blur">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span>Feature Maps</span> <span>🧠</span>
                  </CardTitle>
                  <p className="mt-1 text-sm text-stone-600">
                    A peek inside the layers as they react to your sound.
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3">
                    {main.map(([mainName, mainData], idx) => (
                      <motion.div
                        key={mainName}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.03 }}
                        className="space-y-4 rounded-xl border border-stone-200 bg-white/50 p-3"
                        whileHover={{ y: -2 }}
                      >
                        <div>
                          <h4 className="mb-2 font-medium text-stone-700">{mainName}</h4>
                          <FeatureMap data={mainData.values} title={`${mainData.shape.join(" x ")}`} />
                        </div>
                        {internals[mainName] && (
                          <div className="h-80 overflow-y-auto rounded border border-stone-200 bg-stone-50 p-2">
                            <div className="space-y-2">
                              {internals[mainName]
                                .sort(([a], [b]) => a.localeCompare(b))
                                .map(([layerName, layerData]) => (
                                  <FeatureMap
                                    key={layerName}
                                    data={layerData.values}
                                    title={layerName.replace(`${mainName}.`, "")}
                                    internal={true}
                                  />
                                ))}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </div>
                  <div className="mt-5 flex justify-end">
                    <ColorScale width={200} height={16} min={-1} max={1} />
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Achievements + Collection */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <motion.div whileHover={{ y: -2 }}>
                <Card className="border-stone-200 bg-white/70 backdrop-blur">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2">
                      <span>Achievements</span> <span>🏅</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {ACHIEVEMENTS.map((a, i) => {
                        const unlocked = unlockedSet.has(a.id);
                        return (
                          <motion.div
                            key={a.id}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.03 }}
                            className={`rounded-xl border p-3 transition ${
                              unlocked ? "border-emerald-200 bg-emerald-50/60" : "border-stone-200 bg-white/60"
                            }`}
                            whileHover={{ scale: 1.01 }}
                          >
                            <div className="flex items-start gap-3">
                              <div className="text-2xl">{a.icon}</div>
                              <div className="flex-1">
                                <div className="flex items-center justify-between">
                                  <div className="font-medium text-stone-800">{a.title}</div>
                                  <Badge variant={unlocked ? "default" : "secondary"}>
                                    {unlocked ? "Unlocked" : `${a.points} XP`}
                                  </Badge>
                                </div>
                                <div className="text-sm text-stone-600">{a.description}</div>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              <motion.div whileHover={{ y: -2 }}>
                <Card className="border-stone-200 bg-white/70 backdrop-blur">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2">
                      <span>Your Collection</span> <span>📦</span>
                    </CardTitle>
                    <div className="mt-2 flex items-center gap-2">
                      <Progress value={collectionProgress} className="h-2" />
                      <div className="text-xs text-stone-600">
                        {game.classesCollected.length}/{CLASSES.length} collected
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="grid grid-cols-5 gap-2 md:grid-cols-8 lg:grid-cols-10">
                      {CLASSES.map((c, idx) => {
                        const collected = game.classesCollected.includes(c);
                        return (
                          <motion.div
                            key={c}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: idx * 0.005 }}
                            whileHover={{ scale: 1.05 }}
                            className={`flex cursor-default flex-col items-center justify-center rounded-lg border p-2 text-xs ${
                              collected
                                ? "border-emerald-200 bg-emerald-50/60"
                                : "border-stone-200 bg-white/60 opacity-60"
                            }`}
                            title={c.replaceAll("_", " ")}
                          >
                            <div className="text-lg">{getEmojiForClass(c)}</div>
                            <div className="mt-1 w-full text-center break-words text-[10px] text-stone-700">
                              {c.replaceAll("_", " ")}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            </motion.div>

            {/* History */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="border-stone-200 bg-white/70 backdrop-blur">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2">
                    <span>Recent History</span> <span>🕘</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {game.history.length === 0 ? (
                    <div className="text-sm text-stone-500">No uploads yet. Try a file!</div>
                  ) : (
                    <div className="space-y-2">
                      {game.history.slice(0, 8).map((h, idx) => (
                        <motion.div
                          key={h.ts + "-" + idx}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.02 }}
                          className="flex items-center justify-between rounded-lg border border-stone-200 bg-white/60 p-2"
                          whileHover={{ scale: 1.01 }}
                        >
                          <div className="flex items-center gap-3">
                            <div className="text-xl">{getEmojiForClass(h.topClass)}</div>
                            <div className="text-sm">
                              {h.topClass.replaceAll("_", " ")}
                              <div className="text-xs text-stone-500">{new Date(h.ts).toLocaleString()}</div>
                            </div>
                          </div>
                          <Badge variant="secondary">{(h.confidence * 100).toFixed(1)}%</Badge>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </div>
        )}
      </div>
    </main>
  );
}