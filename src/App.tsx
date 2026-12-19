import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Feather,
  Flame,
  Link2,
  Lock,
  LogOut,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Target,
  Trees,
  Users,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { ClassPreviewCanvas } from './components/ClassPreviewCanvas';
import { TacticalMinimap } from './components/TacticalMinimap';
import {
  CLASSES,
  DIFFICULTY_PACTS,
  MAPS,
  MAX_UPGRADE_LEVEL,
  MAX_WAVES,
  RELICS,
  WEAPONS,
} from './game/config';
import { GameEngine } from './game/engine';
import { CharacterClass, HudSnapshot, MapId, RelicId } from './game/types';

const CLASS_PORTRAITS: Record<CharacterClass, string> = {
  archer: '/src/assets/images/portrait_sylvan_archer_1797634107278.jpg',
  gunslinger: '/src/assets/images/portrait_wanderer_gunslinger_1797634108402.jpg',
  assassin: '/assets/aistudio/image_d6529361.png',
  priest: '/src/assets/images/portrait_high_priestess_1797639907028.jpg',
};

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [nickname, setNickname] = useState('Guardiã');
  const [selectedClass, setSelectedClass] = useState<CharacterClass>('assassin');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [failedPortraits, setFailedPortraits] = useState<Record<string, boolean>>({});
  const [pauseTab, setPauseTab] = useState<'resumo' | 'atalhos'>('resumo');
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (roomParam.length === 4) {
      setJoinCode(roomParam);
    }
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new GameEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleCreateRoom = async () => {
    if (!engineRef.current || busy) return;
    setLobbyError(null);
    setBusy(true);
    try {
      await engineRef.current.startNewRoom(nickname, selectedClass);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!engineRef.current || busy) return;
    setLobbyError(null);
    setBusy(true);
    try {
      const res = await engineRef.current.joinExistingRoom(joinCode, nickname, selectedClass);
      if (!res.ok && res.error) {
        setLobbyError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRoomCode = () => {
    if (!hud?.roomCode) return;
    navigator.clipboard?.writeText(hud.roomCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyInviteLink = () => {
    if (!hud?.roomCode || hud.mode !== 'online') return;
    const url = `${window.location.origin}/?room=${hud.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const phase = hud?.phase || 'lobby';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#090b0f] text-[#f4f7f5]">
      {/* Isolated Full-Viewport Three.js WebGL Mount */}
      <div
        ref={mountRef}
        className={`relative w-full h-full ${
          phase === 'playing' && !hud?.upgradeChoices && !hud?.paused
            ? 'cursor-crosshair'
            : 'cursor-default'
        }`}
      />

      {/* ==================== TELA INICIAL / LOBBY TÁTICO ==================== */}
      {phase === 'lobby' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-3 sm:p-5 bg-[#05070a]/78 overflow-y-auto">
          <div className="w-full max-w-[1120px] bg-[#0a0d12]/97 border border-[#d4a94e]/35 p-4 sm:p-6 shadow-2xl animate-modal-enter my-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-white/12">
              <div>
                <div className="font-mono-num text-[11px] uppercase tracking-[0.22em] text-[#d4a94e]">
                  FANTASIA SOMBRIA 3D · PBR REALISTA · COOPERATIVO ONLINE
                </div>
                <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#f8faf9]">
                  Abismo
                </h1>
              </div>
              <div className="font-mono-num text-xs text-[#38bdf8] flex items-center gap-2">
                <span className="inline-block w-2 h-2 bg-[#38bdf8]" />
                <span>SALAS MULTIPLAYER &amp; SOLO ATIVAS</span>
              </div>
            </div>

            {/* Body Grid */}
            <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left: 4 Playable Heroine Classes (compact 2×2 grid) */}
              <div className="lg:col-span-7 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.14em] text-[#8fa397] font-mono-num">
                  <span>SELEÇÃO DE OPERADORA</span>
                  <span>4 CLASSES</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                  {(['archer', 'gunslinger', 'assassin', 'priest'] as CharacterClass[]).map((clsKey) => {
                    const def = CLASSES[clsKey];
                    const baseWeapon = WEAPONS[def.baseWeapon];
                    const active = selectedClass === clsKey;

                    return (
                      <button
                        key={clsKey}
                        type="button"
                        onClick={() => setSelectedClass(clsKey)}
                        className={`w-full text-left p-3 transition-colors duration-150 border-2 flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-[#e5b95c] ${
                          active
                            ? 'bg-[#121c17] border-[#e5b95c]'
                            : 'bg-[#0d1411] border-white/10 hover:border-white/30 hover:bg-[#101915]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 overflow-hidden border border-white/20 bg-[#080c0a]">
                            {!failedPortraits[clsKey] ? (
                              <img
                                src={CLASS_PORTRAITS[clsKey]}
                                alt={`Retrato de ${def.name}`}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedPortraits((prev) => ({ ...prev, [clsKey]: true }))
                                }
                                className="w-full h-full object-cover object-top"
                              />
                            ) : (
                              <ClassPreviewCanvas cls={clsKey} selected={active} />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <h2 className="font-display text-sm sm:text-base font-bold text-[#f8faf9] truncate">
                                {def.name}
                              </h2>
                            </div>
                            <span
                              className="inline-block font-mono-num text-[10px] uppercase tracking-wider"
                              style={{ color: active ? '#e5b95c' : def.accentColor }}
                            >
                              {active ? 'SELECIONADA' : def.title}
                            </span>
                            <div className="mt-1.5 font-mono-num text-[10px] text-[#97aba0]">
                              <span className="text-[#f4f7f5]">{baseWeapon.name}</span>
                            </div>
                            <div className="mt-0.5 font-mono-num text-[10px] text-[#8fa397]">
                              PV {def.maxHp} · VEL {def.speed}
                            </div>
                          </div>
                        </div>

                        <p className="mt-2 text-[11px] leading-snug text-[#b2c2b8] line-clamp-3">
                          {def.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Map, Relics, Pacts & Deployment */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-[#0e1218] border border-white/12 p-4 gap-3.5">
                <div className="space-y-3.5">
                  {/* Map Selector */}
                  <div>
                    <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9eb0a5] mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-[#d4a94e]" />
                        MAPA
                      </span>
                      <span>{(hud?.unlockedMaps || ['glade']).length}/2 LIBERADOS</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(['glade', 'frozen_ruins'] as MapId[]).map((mId) => {
                        const m = MAPS[mId];
                        const unlocked = (hud?.unlockedMaps || ['glade']).includes(mId);
                        const active = (hud?.mapId || 'glade') === mId;
                        return (
                          <button
                            key={mId}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => engineRef.current?.setMap(mId)}
                            className={`text-left p-2.5 border transition-colors ${
                              !unlocked
                                ? 'bg-[#090c10] border-white/8 opacity-55 cursor-not-allowed'
                                : active
                                  ? 'bg-[#161c26] border-[#d4a94e]'
                                  : 'bg-[#0b0f14] border-white/12 hover:border-white/30'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono-num text-[10px]">
                              <span className="font-bold truncate text-[#f8faf9] flex items-center gap-1">
                                {mId === 'frozen_ruins' ? (
                                  <Snowflake className="w-3 h-3 text-[#38bdf8] shrink-0" />
                                ) : (
                                  <Trees className="w-3 h-3 text-[#34d399] shrink-0" />
                                )}
                                <span className="truncate">{mId === 'glade' ? 'Clareira' : 'Ruínas Astrais'}</span>
                              </span>
                              {!unlocked && <Lock className="w-3 h-3 text-[#94a3b8] shrink-0" />}
                            </div>
                            <div className="mt-1 font-mono-num text-[9px] uppercase tracking-wider text-[#8fa397]">
                              {unlocked ? m.difficultyLabel : 'VENÇA MAPA 1'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Equipped Relic (Wings & Halo) */}
                  <div>
                    <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9eb0a5] mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <Feather className="w-3 h-3 text-[#38bdf8]" />
                        RELÍQUIA VISUAL (ASAS &amp; HALO)
                      </span>
                      <span>{(hud?.unlockedRelics || []).length}/2</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engineRef.current?.setEquippedRelic(null)}
                        className={`px-2 py-1.5 border font-mono-num text-[10px] transition-colors ${
                          !hud?.equippedRelic
                            ? 'bg-[#161c26] border-[#d4a94e] text-[#f8faf9]'
                            : 'bg-[#0b0f14] border-white/10 text-[#8fa397]'
                        }`}
                      >
                        Nenhuma
                      </button>
                      {(['glade_wings', 'frost_wings'] as RelicId[]).map((rId) => {
                        const r = RELICS[rId];
                        const unlocked = (hud?.unlockedRelics || []).includes(rId);
                        const active = hud?.equippedRelic === rId;
                        return (
                          <button
                            key={rId}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => engineRef.current?.setEquippedRelic(rId)}
                            title={unlocked ? r.bonusText : r.description}
                            className={`px-2 py-1.5 border font-mono-num text-[10px] transition-colors flex items-center justify-center gap-1 truncate ${
                              !unlocked
                                ? 'bg-[#090c10] border-white/8 text-[#64748b] cursor-not-allowed'
                                : active
                                  ? 'bg-[#161c26] border-[#38bdf8] text-[#f8faf9]'
                                  : 'bg-[#0b0f14] border-white/12 text-[#b2c2b8]'
                            }`}
                          >
                            {!unlocked && <Lock className="w-2.5 h-2.5 shrink-0" />}
                            <span className="truncate">{rId === 'glade_wings' ? 'Crepuscular' : 'Astral Gelo'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Difficulty Pacts */}
                  <div>
                    <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9eb0a5] mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <Flame className="w-3 h-3 text-[#f97316]" />
                        PACTOS DE DIFICULDADE (OPCIONAL)
                      </span>
                      <span className="text-[#d4a94e]">{(hud?.activePacts || []).length} ATIVOS</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DIFFICULTY_PACTS.map((pact) => {
                        const active = (hud?.activePacts || []).includes(pact.id);
                        return (
                          <button
                            key={pact.id}
                            type="button"
                            onClick={() => engineRef.current?.togglePact(pact.id)}
                            title={pact.description}
                            className={`p-2 border text-left transition-colors ${
                              active
                                ? 'bg-[#211414] border-[#dc2626] text-[#fecaca]'
                                : 'bg-[#0b0f14] border-white/10 text-[#9eb0a5] hover:border-white/25'
                            }`}
                          >
                            <div className="font-mono-num text-[9px] font-bold truncate">
                              {pact.name.replace('Horda ', '').replace('Titãs ', '').replace('Ritmo ', '')}
                            </div>
                            <div className="mt-0.5 font-mono-num text-[9px]" style={{ color: active ? '#fbbf24' : '#64748b' }}>
                              +{Math.round((pact.xpMult - 1) * 100)}% XP
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Nickname & Create/Join */}
                  <div>
                    <label
                      htmlFor="player-nickname"
                      className="block font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9eb0a5] mb-1"
                    >
                      IDENTIFICAÇÃO
                    </label>
                    <input
                      id="player-nickname"
                      type="text"
                      maxLength={16}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="Seu apelido"
                      className="w-full h-10 px-3 bg-[#090b0f] border border-white/18 text-sm text-[#f8faf9] placeholder-[#5a6c61] focus:outline-none focus:border-[#d4a94e]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCreateRoom}
                    className="w-full h-11 px-5 bg-[#d4a94e] hover:bg-[#e4bc62] active:scale-[0.99] text-[#090b0f] font-display font-bold text-sm uppercase tracking-wider transition-all duration-150 whitespace-nowrap disabled:opacity-60"
                  >
                    {busy ? 'CONECTANDO...' : 'CRIAR SALA ONLINE'}
                  </button>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={joinCode}
                      onChange={(e) =>
                        setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                      }
                      placeholder="ABCD"
                      aria-label="Código da sala"
                      className="w-24 h-10 px-2.5 bg-[#090b0f] border border-white/18 text-center font-mono-num text-sm font-bold tracking-[0.22em] text-[#f8faf9] placeholder-[#53645a] focus:outline-none focus:border-[#d4a94e]"
                    />
                    <button
                      type="button"
                      disabled={busy || joinCode.length < 4}
                      onClick={handleJoinRoom}
                      className="flex-1 h-10 px-4 bg-[#141a22] hover:bg-[#1c2430] border border-white/15 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#f4f7f5] transition-colors whitespace-nowrap disabled:opacity-40"
                    >
                      ENTRAR NA SALA
                    </button>
                  </div>

                  {lobbyError && (
                    <p
                      role="alert"
                      className="text-xs leading-relaxed text-[#fecaca] bg-[#2f1215] border border-[#ef4444]/50 px-3 py-2"
                    >
                      {lobbyError}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-white/10 font-mono-num text-[10px] text-[#8fa397] flex flex-wrap items-center justify-between gap-2">
                  <span>WASD · MOUSE · ESPAÇO · SHIFT (ROLAR) · BOTÃO DIR. (3D) · SCROLL (ZOOM)</span>
                  <span className="text-[#d4a94e]">Q · E · R (NV.6) · ESC</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== HUD TÁTICO MINIMALISTA (SEM BLUR SOBRE WEBGL) ==================== */}
      {phase === 'playing' && hud && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {/* Floating World-Space HTML Nameplates (Local Hero + Online Allies) */}
          {hud.nameplates.map((np) => (
            <div
              key={np.id}
              style={{
                transform: `translate(${np.x}px, ${np.y}px) translate(-50%, -100%)`,
              }}
              className="absolute top-0 left-0 flex flex-col items-center gap-0.5 select-none will-change-transform"
            >
              {(np.buffDmg || np.buffSpd) && (
                <div className="flex items-center gap-1 font-mono-num text-[8px] font-bold tracking-wider">
                  {np.buffDmg && (
                    <span className="px-1 bg-[#422006]/90 border border-[#fbbf24]/70 text-[#fde047]">
                      +DANO
                    </span>
                  )}
                  {np.buffSpd && (
                    <span className="px-1 bg-[#0c4a6e]/90 border border-[#38bdf8]/70 text-[#bae6fd]">
                      +VEL
                    </span>
                  )}
                </div>
              )}
              <div
                className={`px-1.5 py-0.5 font-mono-num text-[10px] font-bold leading-none whitespace-nowrap border ${
                  np.downed
                    ? 'bg-[#2f1215]/92 border-[#ef4444]/80 text-[#fecaca]'
                    : np.isLocal
                      ? 'bg-[#090b0f]/86 border-[#e5b95c]/65 text-[#f8faf9]'
                      : 'bg-[#09131c]/88 border-[#38bdf8]/70 text-[#7dd3fc]'
                }`}
              >
                {np.downed ? '✚ ' : ''}
                {np.name}
              </div>
              <div className="w-12 h-[3px] bg-black/80 overflow-hidden border border-white/15">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round(np.hpRatio * 100)}%`,
                    backgroundColor: np.downed
                      ? '#ef4444'
                      : np.isLocal
                        ? np.hpRatio > 0.35
                          ? '#10b981'
                          : '#ef4444'
                        : '#38bdf8',
                  }}
                />
              </div>
            </div>
          ))}

          {/* Top Center: Compact Wave & Boss Strip */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[min(430px,calc(100vw-24px))] flex flex-col items-center gap-2">
            <div className="w-full bg-[#090b0f]/94 border-2 border-white/18 px-4 py-2">
              <div className="flex items-center justify-between font-mono-num text-xs gap-2">
                <span className="font-bold text-[#d4a94e] tracking-wider whitespace-nowrap">
                  ONDA {hud.wave}/{hud.maxWaves}
                </span>
                <span className="text-sm font-bold text-[#f8faf9]">
                  {formatClock(hud.elapsedSeconds)}
                </span>
                <span className="text-[#9eb0a5] whitespace-nowrap">ABATES {hud.kills}</span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] tracking-wider gap-2">
                <span className="uppercase font-semibold truncate" style={{ color: hud.waveThemeColor }}>
                  {hud.waveThemeName}
                </span>
                <span className="text-[#fbbf24] shrink-0">
                  MB {hud.miniBossesAlive} · BAÚS {hud.chestsOnMap}
                </span>
              </div>
              <div className="mt-1.5 h-[3px] w-full bg-white/12 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.round(hud.waveProgress * 100)}%`,
                    backgroundColor: hud.wave === MAX_WAVES ? '#ef4444' : hud.waveThemeColor,
                  }}
                />
              </div>
            </div>

            {/* Online Co-op Scaling Badge (+30% HP & +30% Monsters per extra player) */}
            {hud.playerCount > 1 && (
              <div className="px-3 py-1 bg-[#0b1520]/94 border border-[#38bdf8]/55 font-mono-num text-[10px] font-bold tracking-wider text-[#7dd3fc] flex items-center gap-2">
                <Users className="w-3 h-3 shrink-0" />
                <span>
                  {hud.playerCount} JOGADORES · +{hud.onlineScalePct}% PV / +{hud.onlineScalePct}% MONSTROS
                </span>
              </div>
            )}

            {/* Golden Horde Event Banner */}
            {hud.goldenHordeActive && (
              <div className="px-3.5 py-1 bg-[#291f06]/95 border border-[#facc15] font-mono-num text-[10px] font-bold tracking-wider text-[#fde047] flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>HORDA DOURADA ATIVA · XP EXTRA &amp; ÍMÃ GLOBAL!</span>
              </div>
            )}

            {/* Dynamic Map Objective Bar */}
            {hud.activeObjective && (
              <div className="w-[min(420px,calc(100vw-24px))] bg-[#0a131c]/94 border border-[#38bdf8]/65 px-3.5 py-2">
                <div className="flex items-center justify-between font-mono-num text-[10px] gap-2">
                  <span className="font-bold text-[#7dd3fc] flex items-center gap-1.5 truncate">
                    <Target className="w-3 h-3 shrink-0" />
                    <span className="truncate">{hud.activeObjective.title}</span>
                  </span>
                  <span className="text-[#f8faf9] shrink-0">{hud.activeObjective.timeLeft}s</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-black/70 overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-all duration-150"
                    style={{ width: `${Math.round(hud.activeObjective.progress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Downed / Revive Circle Overlay Banner */}
            {hud.downed && (
              <div className="w-[min(420px,calc(100vw-24px))] bg-[#1c0c10]/95 border-2 border-[#38bdf8] px-4 py-2.5 text-center">
                <div className="font-display text-sm font-bold text-[#7dd3fc]">
                  VOCÊ CAIU — FIQUE NO CÍRCULO PARA REVIVER
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-[#fecaca]">
                  Auto-reviver em {hud.autoRespawnTimer}s · Progresso {Math.round(hud.reviveProgress * 100)}%
                </div>
                <div className="mt-1.5 h-2 w-full bg-black/70 overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-all duration-100"
                    style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Boss Health Bar */}
            {hud.boss.active && (
              <div className="w-[min(520px,calc(100vw-24px))] bg-[#140a0c]/94 border border-[#ef4444]/65 px-4 py-2.5">
                <div className="flex items-center justify-between gap-2 font-mono-num text-xs">
                  <span className="font-display font-bold uppercase tracking-wider text-[#fecaca]">
                    {hud.boss.name}
                  </span>
                  <span className="text-[#fca5a5]">
                    {hud.boss.hp} / {hud.boss.maxHp}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-black/75 overflow-hidden">
                  <div
                    className="h-full bg-[#ef4444] transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                    }}
                  />
                </div>
                {hud.boss.shielded && (
                  <div className="mt-1 font-mono-num text-[10px] uppercase tracking-wider text-[#e879f9] text-center">
                    BARREIRA ATIVA · DESTRUA OS PILARES DE ENERGIA
                  </div>
                )}
              </div>
            )}

            {/* Compact Top Wave-Cleared Notification */}
            {hud.waveClearNotice && (
              <div
                className="relative overflow-hidden px-3 py-1 bg-[#070b0a]/95 border border-emerald-400/50 flex items-center gap-2.5 animate-modal-enter"
                aria-live="polite"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                <span className="font-mono-num text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200">
                  ONDA {hud.waveClearNotice.wave} CONCLUÍDA
                </span>
                <span className="font-mono-num text-[10px] font-semibold text-white/70">
                  +{hud.waveClearNotice.kills} ABATES
                </span>
                <div
                  className="absolute bottom-0 left-0 h-[2px] bg-emerald-400 transition-[width] duration-75"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.waveClearNotice.remaining / Math.max(0.1, hud.waveClearNotice.total)) * 100))}%`,
                    backgroundColor: hud.waveClearNotice.color || '#34d399',
                  }}
                />
              </div>
            )}

            {/* Wave Banner */}
            {hud.waveBanner && (
              <div className="px-4 py-1.5 bg-[#090b0f]/95 border-l-2 border-r-2 border-[#d4a94e] font-display text-xs sm:text-sm font-bold tracking-wide text-[#f8faf9] animate-modal-enter">
                {hud.waveBanner}
              </div>
            )}
          </div>

          {/* Top Left: Combo Streak, Active Synergies & Co-op Squad Panel */}
          <div className="absolute top-3 left-3 flex flex-col gap-2 w-[212px]">
            {hud.comboCount >= 3 && (
              <div className="bg-[#1b1407]/94 border border-[#f59e0b]/70 px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[9px] uppercase tracking-[0.14em] text-[#fbbf24]">
                    COMBO DE ABATES
                  </div>
                  <div className="font-display text-lg font-bold text-[#fde047] leading-tight">
                    ×{hud.comboCount}
                  </div>
                </div>
                <span className="font-mono-num text-[10px] font-bold text-[#f5d073]">
                  {hud.comboTimer.toFixed(1)}s
                </span>
              </div>
            )}

            {hud.activeSynergies.length > 0 && (
              <div className="bg-[#090b0f]/92 border border-[#d4a94e]/40 px-3 py-2 space-y-1">
                <div className="font-mono-num text-[9px] uppercase tracking-[0.14em] text-[#d4a94e]">
                  SINERGIAS ATIVAS
                </div>
                {hud.activeSynergies.map((synName) => (
                  <div key={synName} className="font-mono-num text-[10px] font-bold truncate text-[#f5d073]">
                    ✦ {synName}
                  </div>
                ))}
              </div>
            )}

            {hud.allies.length > 0 && (
              <div className="bg-[#090b0f]/92 border border-white/15 px-3 py-2.5">
                <div className="flex items-center gap-1.5 font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9eb0a5] mb-2">
                  <Users className="w-3 h-3 text-[#38bdf8]" />
                  <span>ESQUADRÃO ({hud.allies.length})</span>
                </div>
                <div className="space-y-2">
                  {hud.allies.map((ally) => (
                    <div key={ally.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[#f4f7f5]">
                          {ally.downed ? '✚ ' : ''}
                          {ally.name}
                        </span>
                        <span
                          className="font-mono-num text-[10px] shrink-0"
                          style={{ color: ally.downed ? '#f87171' : '#38bdf8' }}
                        >
                          {ally.downed ? 'CAÍDO' : `NV.${ally.level}`}
                        </span>
                      </div>
                      <div className="mt-1 h-[3px] w-full bg-white/12">
                        <div
                          className="h-full"
                          style={{
                            width: ally.downed
                              ? `${Math.round(ally.reviveProgress * 100)}%`
                              : `${Math.max(0, Math.min(100, (ally.hp / Math.max(1, ally.maxHp)) * 100))}%`,
                            backgroundColor: ally.downed ? '#38bdf8' : '#34d399',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Top Right: Controls + Tactical Radar Minimap */}
          <div className="pointer-events-auto absolute top-3 right-3 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyRoomCode}
                title="Copiar código da sala"
                className="h-8 px-2.5 bg-[#0a0f0d]/92 hover:bg-[#141f1a] border border-white/15 flex items-center gap-1.5 font-mono-num text-[11px] text-[#f4f7f5] transition-colors"
              >
                <span className="text-[#8fa397]">{hud.mode === 'online' ? 'SALA' : 'SOLO'}</span>
                <span className="font-bold text-[#e5b95c] tracking-wider">{hud.roomCode}</span>
                {copiedCode ? (
                  <Check className="w-3 h-3 text-[#34d399]" />
                ) : (
                  <Copy className="w-3 h-3 text-[#8fa397]" />
                )}
              </button>

              {hud.mode === 'online' && (
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  title="Copiar link de convite para amigos"
                  className="h-8 px-2.5 bg-[#121c17] hover:bg-[#192b22] border border-[#e5b95c]/45 flex items-center gap-1.5 font-mono-num text-[11px] text-[#e5b95c] transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3 h-3 text-[#34d399]" />
                      <span className="hidden sm:inline text-[#34d399]">COPIADO</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3 h-3" />
                      <span className="hidden sm:inline">CONVIDAR</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                title="Pausar (ESC)"
                aria-label="Pausar jogo"
                className="h-8 px-2.5 bg-[#0a0f0d]/92 hover:bg-[#141f1a] border border-white/15 flex items-center gap-1 font-mono-num text-[11px] text-[#f4f7f5] transition-colors"
              >
                <Pause className="w-3 h-3 text-[#e5b95c]" />
                <span className="hidden sm:inline">ESC</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Ativar áudio' : 'Silenciar áudio'}
                className="h-8 w-8 bg-[#0a0f0d]/92 hover:bg-[#141f1a] border border-white/15 flex items-center justify-center text-[#f4f7f5] transition-colors"
              >
                {hud.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#ef4444]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.returnToLobby()}
                aria-label="Voltar ao início"
                className="h-8 w-8 bg-[#0a0f0d]/92 hover:bg-[#2a1216] border border-white/15 flex items-center justify-center text-[#f4f7f5] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            <TacticalMinimap engineRef={engineRef} />
          </div>

          {/* Bottom Left: Tactical Vitality, Shield, Dash & Upgrade Levels */}
          <div className="absolute bottom-7 left-3 w-[min(310px,calc(100vw-24px))] bg-[#0a0f0d]/92 border border-white/15 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-display font-bold text-[#f8faf9] truncate">
                {hud.playerName}
              </span>
              <div className="flex items-center gap-2 font-mono-num text-[11px] shrink-0">
                {hud.inSlowVegetation && (
                  <span className="text-[#a3e635] flex items-center gap-1">
                    <Trees className="w-3 h-3" />
                    LENTO
                  </span>
                )}
                {hud.skillCdrPct > 0 && (
                  <span className="text-[#4ade80]">-{hud.skillCdrPct}% CDR</span>
                )}
              </div>
            </div>

            {/* HP */}
            <div>
              <div className="flex items-center justify-between font-mono-num text-[11px] mb-1">
                <span className="text-[#9eb0a5]">VIDA</span>
                <span className="font-bold text-[#f8faf9]">
                  {hud.hp} / {hud.maxHp}
                </span>
              </div>
              <div className="h-2 w-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100))}%`,
                    backgroundColor: hud.hp / Math.max(1, hud.maxHp) > 0.35 ? '#10b981' : '#ef4444',
                  }}
                />
              </div>
            </div>

            {/* Shield */}
            {hud.maxEnergyShield > 0 && (
              <div>
                <div className="flex items-center justify-between font-mono-num text-[10px] mb-0.5">
                  <span className="text-[#38bdf8]">ESCUDO</span>
                  <span className="text-[#bae6fd]">
                    {hud.energyShield} / {hud.maxEnergyShield}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.energyShield / Math.max(1, hud.maxEnergyShield)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Dash, Shift Roll & Priest Support Buffs */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center gap-2 font-mono-num text-[10px]">
                <span className="text-[#8fa397] shrink-0">ESQUIVA [ESPAÇO]</span>
                <div className="h-1 flex-1 bg-white/12 overflow-hidden">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${Math.round(hud.dashReadyRatio * 100)}%`,
                      backgroundColor: hud.dashReadyRatio >= 1 ? '#e5b95c' : '#64748b',
                    }}
                  />
                </div>
                {hud.shieldRemaining > 0 && (
                  <span className="text-[#e5b95c] shrink-0">{hud.shieldRemaining.toFixed(1)}s</span>
                )}
              </div>

              {(hud.buffDmgRemaining > 0 || hud.buffSpdRemaining > 0) && (
                <div className="flex flex-wrap gap-1.5 font-mono-num text-[9px] font-bold">
                  {hud.buffDmgRemaining > 0 && (
                    <span className="px-1.5 py-0.5 bg-[#422006] border border-[#fbbf24]/70 text-[#fde047]">
                      +30% DANO · {hud.buffDmgRemaining.toFixed(1)}s
                    </span>
                  )}
                  {hud.buffSpdRemaining > 0 && (
                    <span className="px-1.5 py-0.5 bg-[#0c4a6e] border border-[#38bdf8]/70 text-[#bae6fd]">
                      +VEL/-CDR · {hud.buffSpdRemaining.toFixed(1)}s
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between font-mono-num text-[10px] text-[#9eb0a5]">
                <span>
                  VEL <strong className="text-[#4ade80]">{hud.upgradeLevels.speed}/5</strong>
                </span>
                <span>
                  TIROS <strong className="text-[#38bdf8]">{hud.upgradeLevels.multishot}/5</strong>
                </span>
                <span>
                  ÉGIDE <strong className="text-[#22d3ee]">{hud.upgradeLevels.vitality}/5</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Right: Tactical Skill Deck [Q] [E] [R] */}
          <div className="pointer-events-auto absolute bottom-7 right-3 flex items-stretch gap-2">
            {/* [Q] */}
            {(() => {
              const sk = hud.skillQ;
              const isActive = sk.activeRemaining > 0;
              const onCd = !isActive && sk.cooldown > 0;
              const pct = isActive
                ? Math.round((sk.activeRemaining / Math.max(0.1, sk.maxActive)) * 100)
                : Math.round(sk.readyRatio * 100);
              return (
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerSkillQ()}
                  disabled={isActive || onCd}
                  title={`${sk.name}: ${sk.description}`}
                  className={`w-[138px] sm:w-[148px] px-3 py-2 text-left border transition-colors ${
                    isActive
                      ? 'bg-[#10241b] border-[#34d399]'
                      : onCd
                        ? 'bg-[#0a0f0d]/88 border-white/10 opacity-75'
                        : 'bg-[#0a0f0d]/94 border-white/25 hover:border-[#e5b95c] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span
                      className="inline-flex items-center justify-center w-5 h-5 font-bold border"
                      style={{
                        borderColor: isActive ? '#34d399' : sk.color,
                        color: isActive ? '#071c13' : sk.color,
                        backgroundColor: isActive ? '#34d399' : 'transparent',
                      }}
                    >
                      Q
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: isActive ? '#34d399' : onCd ? '#94a3b8' : '#e5b95c' }}
                    >
                      {isActive
                        ? `${sk.activeRemaining.toFixed(1)}s`
                        : onCd
                          ? `${sk.cooldown.toFixed(1)}s`
                          : 'PRONTA'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-semibold text-[#f4f7f5] truncate">
                    {sk.name}
                  </div>
                  <div className="mt-1.5 h-[3px] w-full bg-white/12">
                    <div
                      className="h-full transition-all duration-100"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isActive ? '#34d399' : onCd ? '#64748b' : sk.color,
                      }}
                    />
                  </div>
                </button>
              );
            })()}

            {/* [E] */}
            {(() => {
              const sk = hud.skillE;
              const isActive = sk.activeRemaining > 0;
              const onCd = !isActive && sk.cooldown > 0;
              const pct = isActive
                ? Math.round((sk.activeRemaining / Math.max(0.1, sk.maxActive)) * 100)
                : Math.round(sk.readyRatio * 100);
              return (
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerSkillE()}
                  disabled={isActive || onCd}
                  title={`${sk.name}: ${sk.description}`}
                  className={`w-[138px] sm:w-[148px] px-3 py-2 text-left border transition-colors ${
                    isActive
                      ? 'bg-[#241d0c] border-[#fbbf24]'
                      : onCd
                        ? 'bg-[#0a0f0d]/88 border-white/10 opacity-75'
                        : 'bg-[#0a0f0d]/94 border-white/25 hover:border-[#fbbf24] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span
                      className="inline-flex items-center justify-center w-5 h-5 font-bold border"
                      style={{
                        borderColor: isActive ? '#fbbf24' : sk.color,
                        color: isActive ? '#1f1604' : sk.color,
                        backgroundColor: isActive ? '#fbbf24' : 'transparent',
                      }}
                    >
                      E
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: isActive ? '#fbbf24' : onCd ? '#94a3b8' : '#e5b95c' }}
                    >
                      {isActive
                        ? `${sk.activeRemaining.toFixed(1)}s`
                        : onCd
                          ? `${sk.cooldown.toFixed(1)}s`
                          : 'PRONTA'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-semibold text-[#f4f7f5] truncate">
                    {sk.name}
                  </div>
                  <div className="mt-1.5 h-[3px] w-full bg-white/12">
                    <div
                      className="h-full transition-all duration-100"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isActive ? '#fbbf24' : onCd ? '#64748b' : sk.color,
                      }}
                    />
                  </div>
                </button>
              );
            })()}

            {/* [R] */}
            {(() => {
              const sk = hud.skillR;
              const locked = !sk.unlocked;
              const isActive = !locked && sk.activeRemaining > 0;
              const onCd = !locked && !isActive && sk.cooldown > 0;
              const pct = locked
                ? 0
                : isActive
                  ? Math.round((sk.activeRemaining / Math.max(0.1, sk.maxActive)) * 100)
                  : Math.round(sk.readyRatio * 100);
              return (
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerSkillR()}
                  disabled={locked || isActive || onCd}
                  title={
                    locked
                      ? `Desbloqueia no Nível ${sk.unlockLevel}: ${sk.name}`
                      : `${sk.name}: ${sk.description}`
                  }
                  className={`w-[148px] sm:w-[158px] px-3 py-2 text-left border transition-colors ${
                    locked
                      ? 'bg-[#090d0c]/88 border-white/10 opacity-60'
                      : isActive
                        ? 'bg-[#191529] border-[#e5b95c]'
                        : onCd
                          ? 'bg-[#0a0f0d]/88 border-white/10 opacity-75'
                          : 'bg-[#11161c]/95 border-[#e5b95c]/65 hover:border-[#e5b95c] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span
                      className="inline-flex items-center justify-center w-5 h-5 font-bold border"
                      style={{
                        borderColor: locked ? '#475569' : isActive ? '#e5b95c' : sk.color,
                        color: locked ? '#64748b' : isActive ? '#0a0f0d' : sk.color,
                        backgroundColor: isActive ? '#e5b95c' : 'transparent',
                      }}
                    >
                      {locked ? <Lock className="w-3 h-3" /> : 'R'}
                    </span>
                    <span
                      className="font-bold"
                      style={{
                        color: locked ? '#94a3b8' : isActive ? '#e5b95c' : onCd ? '#94a3b8' : '#e5b95c',
                      }}
                    >
                      {locked
                        ? `NV.${sk.unlockLevel}`
                        : isActive
                          ? `${sk.activeRemaining.toFixed(1)}s`
                          : onCd
                            ? `${sk.cooldown.toFixed(1)}s`
                            : 'SUPREMA'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-semibold text-[#f4f7f5] truncate flex items-center gap-1">
                    {!locked && <Sparkles className="w-3 h-3 shrink-0 text-[#e5b95c]" />}
                    <span className="truncate">{sk.name}</span>
                  </div>
                  <div className="mt-1.5 h-[3px] w-full bg-white/12">
                    <div
                      className="h-full transition-all duration-100"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: locked ? '#334155' : isActive ? '#e5b95c' : onCd ? '#64748b' : sk.color,
                      }}
                    />
                  </div>
                </button>
              );
            })()}

            {/* Compact [SHIFT] Dodge Roll Cooldown Slot beside [Q] [E] [R] */}
            {(() => {
              const ready = hud.rollReadyRatio >= 1;
              const pct = Math.round(hud.rollReadyRatio * 100);
              return (
                <div
                  title="Rolamento [Shift]: desvia rapidamente na direção do mouse com invencibilidade"
                  className={`relative w-[68px] sm:w-[74px] px-2 py-2 flex flex-col justify-between border overflow-hidden transition-colors ${
                    ready
                      ? 'bg-[#0b151e]/95 border-[#38bdf8]/75'
                      : 'bg-[#0a0f0d]/88 border-white/12 opacity-80'
                  }`}
                >
                  {/* Vertical cooldown sweep backdrop */}
                  {!ready && (
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#38bdf8]/12 transition-all duration-75"
                      style={{ height: `${pct}%` }}
                    />
                  )}
                  <div className="relative flex items-center justify-between font-mono-num text-[9px]">
                    <span
                      className="px-1 py-0.5 font-bold border leading-none"
                      style={{
                        borderColor: ready ? '#38bdf8' : '#475569',
                        color: ready ? '#0a0f0d' : '#94a3b8',
                        backgroundColor: ready ? '#38bdf8' : 'transparent',
                      }}
                    >
                      SHIFT
                    </span>
                  </div>
                  <div className="relative flex items-center justify-center gap-1 my-0.5 font-mono-num text-[11px] font-bold">
                    <Wind
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: ready ? '#38bdf8' : '#64748b' }}
                    />
                    <span style={{ color: ready ? '#bae6fd' : '#cbd5e1' }}>
                      {ready ? 'OK' : `${hud.rollCooldown.toFixed(1)}s`}
                    </span>
                  </div>
                  <div className="relative h-[3px] w-full bg-white/12">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: ready ? '#38bdf8' : '#64748b',
                      }}
                    />
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Bottom Full-Width Minimalist XP / Power Bonus Strip */}
          <div className="absolute bottom-0 inset-x-0 h-5 bg-[#080c0a] border-t border-white/15 flex items-center px-3">
            <div
              className="absolute inset-y-0 left-0 transition-all duration-150"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100))}%`,
                backgroundColor:
                  hud.level >= hud.maxLevel
                    ? 'rgba(245, 158, 11, 0.65)'
                    : 'rgba(16, 185, 129, 0.58)',
              }}
            />
            <div className="relative z-10 w-full flex items-center justify-between font-mono-num text-[11px] font-semibold text-[#f8faf9]">
              <span>
                {hud.level >= hud.maxLevel
                  ? hud.powerBonusLv > 0
                    ? `NÍVEL ${hud.maxLevel} · PODER +${hud.powerBonusLv}`
                    : `NÍVEL ${hud.maxLevel} · BÔNUS DE PODER`
                  : `NÍVEL ${hud.level} / ${hud.maxLevel}`}
              </span>
              <span>
                {hud.level >= hud.maxLevel
                  ? `PRÓXIMO +PODER · ${hud.xp} / ${hud.xpToNext}`
                  : `XP ${hud.xp} / ${hud.xpToNext}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL DE SUBIDA DE NÍVEL (PAUSADO) ==================== */}
      {phase === 'playing' && hud?.upgradeChoices && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#060a08]/78">
          <div className="w-full max-w-[880px] bg-[#0a0f0d] border border-[#e5b95c]/65 p-6 shadow-2xl animate-modal-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-white/12">
              <div>
                <div className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#e5b95c]">
                  PAUSADO PARA ESCOLHA · TECLAS 1 · 2 · 3
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#f8faf9]">
                  Subiu para o Nível {hud.level} / {hud.maxLevel}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={hud.rerollsLeft <= 0}
                  onClick={() => engineRef.current?.rerollUpgrades()}
                  className="font-mono-num text-xs text-[#7dd3fc] border border-[#38bdf8]/55 bg-[#0c1c28] hover:bg-[#122a3c] px-3 py-1.5 flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Rerolar [R] · {hud.rerollsLeft}</span>
                </button>
                <div className="font-mono-num text-xs text-[#6ee7b7] border border-[#34d399]/40 bg-[#0e1e17] px-3 py-1.5 flex items-center gap-2">
                  <Pause className="w-3.5 h-3.5" />
                  <span>PAUSADO</span>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              {hud.upgradeChoices.map((choice, idx) => {
                const Icon =
                  choice.kind === 'speed'
                    ? Wind
                    : choice.kind === 'vitality'
                      ? Shield
                      : Crosshair;
                const maxed = Boolean(choice.isMaxed);
                const filledCount = maxed
                  ? MAX_UPGRADE_LEVEL
                  : Math.max(0, (choice.nextLevel || 1) - 1);

                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={maxed}
                    onClick={() => engineRef.current?.selectUpgrade(choice.id)}
                    className={`group text-left p-4 flex flex-col justify-between border transition-all duration-150 ${
                      maxed
                        ? 'bg-[#0b100e] border-white/10 opacity-45 cursor-not-allowed'
                        : choice.isEvolution
                          ? 'bg-[#1a150b] border-[#e5b95c] hover:bg-[#241c0d] hover:-translate-y-0.5 cursor-pointer'
                          : 'bg-[#0f1713] border-white/15 hover:border-[#e5b95c] hover:bg-[#14201a] hover:-translate-y-0.5 cursor-pointer'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                        <span
                          className="font-bold flex items-center gap-1.5"
                          style={{ color: choice.isEvolution ? '#e5b95c' : choice.accentColor }}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          {choice.subtitle}
                        </span>
                        <span className="text-[#8fa397]">[{idx + 1}]</span>
                      </div>

                      <h3 className="mt-2.5 font-display text-lg font-bold text-[#f8faf9] group-hover:text-[#e5b95c] transition-colors">
                        {choice.title}
                      </h3>

                      {/* 5-level tactical segmented bar */}
                      <div className="mt-2.5 flex gap-1">
                        {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, segIdx) => {
                          const isCurrent = segIdx < filledCount;
                          const isNext = !maxed && segIdx === filledCount;
                          return (
                            <div
                              key={segIdx}
                              className="h-1.5 flex-1"
                              style={{
                                backgroundColor: isCurrent
                                  ? choice.accentColor
                                  : isNext
                                    ? '#e5b95c'
                                    : 'rgba(255,255,255,0.12)',
                              }}
                            />
                          );
                        })}
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-[#b7c6bd]">
                        {choice.description}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/10 font-mono-num text-[11px] font-bold uppercase tracking-wider text-[#dce5df] group-hover:text-[#e5b95c]">
                      {maxed
                        ? 'NÍVEL MÁXIMO (5/5)'
                        : choice.isEvolution
                          ? 'DESPERTAR EVOLUÇÃO'
                          : 'APLICAR MELHORIA'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TELA DE PAUSA (ESC) ==================== */}
      {phase === 'playing' && hud?.paused && !hud?.upgradeChoices && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#060a08]/82">
          <div className="w-full max-w-[440px] bg-[#0a0f0d] border border-white/20 p-6 shadow-2xl animate-modal-enter">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/12">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#e5b95c]">Jogo Pausado</h2>
                <p className="font-mono-num text-xs text-[#9eb0a5] mt-0.5">
                  ONDA {hud.wave}/{hud.maxWaves} · NV.{hud.level}/{hud.maxLevel} ·{' '}
                  {formatClock(hud.elapsedSeconds)}
                </p>
              </div>
              <span className="font-mono-num text-xs px-2.5 py-1 bg-white/8 border border-white/15 text-[#f4f7f5]">
                ESC
              </span>
            </div>

            {/* Pause Menu Tabs */}
            <div className="mt-3 grid grid-cols-2 border border-white/12 bg-[#070b09]">
              <button
                type="button"
                onClick={() => setPauseTab('resumo')}
                className={`h-9 font-mono-num text-[11px] font-bold uppercase tracking-[0.12em] transition-colors ${
                  pauseTab === 'resumo'
                    ? 'bg-[#e5b95c]/20 text-[#f5d073] border-b-2 border-[#e5b95c]'
                    : 'text-[#8ea196] hover:text-[#f4f7f5]'
                }`}
              >
                Resumo
              </button>
              <button
                type="button"
                onClick={() => setPauseTab('atalhos')}
                className={`h-9 font-mono-num text-[11px] font-bold uppercase tracking-[0.12em] transition-colors ${
                  pauseTab === 'atalhos'
                    ? 'bg-[#38bdf8]/20 text-[#7dd3fc] border-b-2 border-[#38bdf8]'
                    : 'text-[#8ea196] hover:text-[#f4f7f5]'
                }`}
              >
                Atalhos &amp; Funções
              </button>
            </div>

            {pauseTab === 'resumo' ? (
              <div className="mt-3 bg-[#0d1411] border border-white/10 p-3.5 font-mono-num text-[11px] text-[#9eb0a5] space-y-1.5">
                <div className="flex justify-between">
                  <span>PODER [Q]</span>
                  <span className="text-[#34d399]">
                    4s ativo · {hud.skillQ.maxCooldown.toFixed(1)}s recarga
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>HABILIDADE [E]</span>
                  <span className="text-[#fbbf24]">
                    {hud.skillE.maxActive.toFixed(1)}s ativo · {hud.skillE.maxCooldown.toFixed(1)}s recarga
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>SUPREMA [R] (NV.6)</span>
                  <span className="text-[#e5b95c]">
                    {hud.skillR.maxActive.toFixed(1)}s ativo · {hud.skillR.maxCooldown.toFixed(1)}s recarga
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ROLAMENTO [SHIFT]</span>
                  <span className="text-[#38bdf8]">Esquiva curta (invulnerável)</span>
                </div>
                <div className="flex justify-between">
                  <span>REDUÇÃO DE RECARGA</span>
                  <span className="text-[#4ade80]">-{hud.skillCdrPct}%</span>
                </div>
              </div>
            ) : (
              <div className="mt-3 max-h-[250px] overflow-y-auto bg-[#0d1411] border border-white/10 p-3 space-y-2.5 text-[11px]">
                <div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#e5b95c] mb-1">
                    Movimento &amp; Esquiva
                  </div>
                  <div className="space-y-1 text-[#cbd5e1]">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">W A S D / Setas</span>
                      <span className="text-right text-[#9eb0a5]">Mover herói relativo à câmera</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#7dd3fc] bg-white/8 px-1.5 py-0.5">SHIFT</span>
                      <span className="text-right text-[#9eb0a5]">Rolamento rápido c/ invulnerabilidade</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">ESPAÇO</span>
                      <span className="text-right text-[#9eb0a5]">Arrancada tática da classe</span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#34d399] mb-1">
                    Combate &amp; Habilidades
                  </div>
                  <div className="space-y-1 text-[#cbd5e1]">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">Mouse</span>
                      <span className="text-right text-[#9eb0a5]">Mirar em 360° (ataque automático)</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#34d399] bg-white/8 px-1.5 py-0.5">Q</span>
                      <span className="text-right text-[#9eb0a5]">Ativar Poder principal da classe</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#fbbf24] bg-white/8 px-1.5 py-0.5">E</span>
                      <span className="text-right text-[#9eb0a5]">Habilidade tática / Buff de dano</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#e5b95c] bg-white/8 px-1.5 py-0.5">R (NV.6+)</span>
                      <span className="text-right text-[#9eb0a5]">Suprema / Buff de área e recarga</span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#38bdf8] mb-1">
                    Câmera 3D &amp; Sistema
                  </div>
                  <div className="space-y-1 text-[#cbd5e1]">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">Botão Direito + Arrastar</span>
                      <span className="text-right text-[#9eb0a5]">Girar e inclinar visão 3D</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">Scroll</span>
                      <span className="text-right text-[#9eb0a5]">Aproximar / afastar zoom</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">C</span>
                      <span className="text-right text-[#9eb0a5]">Resetar câmera 3D padrão</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#f8fafc] bg-white/8 px-1.5 py-0.5">ESC</span>
                      <span className="text-right text-[#9eb0a5]">Pausar / abrir este menu</span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#c084fc] mb-1">
                    Interações no Mapa (Automático)
                  </div>
                  <div className="space-y-1 text-[#cbd5e1]">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#c084fc] bg-white/8 px-1.5 py-0.5">Obelisco Rúnico</span>
                      <span className="text-right text-[#9eb0a5]">Aproxime-se p/ buffs temporários</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#38bdf8] bg-white/8 px-1.5 py-0.5">Aliado Caído</span>
                      <span className="text-right text-[#9eb0a5]">Fique no círculo azul p/ reviver</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-mono-num text-[#6ee7b7] bg-white/8 px-1.5 py-0.5">Baús &amp; Orbe Verde</span>
                      <span className="text-right text-[#9eb0a5]">Encoste p/ recompensa / cura 20%</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.setPaused(false)}
                className="w-full h-11 px-5 bg-[#e5b95c] hover:bg-[#f0c76e] text-[#090d0c] font-display font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Continuar (ESC)</span>
              </button>

              {hud.mode === 'online' && (
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="w-full h-10 px-4 bg-[#14201a] hover:bg-[#1c2e25] border border-[#e5b95c]/45 text-[#e5b95c] font-mono-num text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-[#34d399]" />
                      <span className="text-[#34d399]">Link de Convite Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4" />
                      <span>Copiar Link da Sala ({hud.roomCode})</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                className="w-full h-10 px-4 bg-[#121c17] hover:bg-[#192821] border border-white/15 text-[#f4f7f5] font-mono-num text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                {hud.muted ? (
                  <>
                    <VolumeX className="w-4 h-4 text-[#ef4444]" />
                    <span>Áudio Silenciado · Ativar</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 text-[#34d399]" />
                    <span>Áudio Ativo · Silenciar</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => engineRef.current?.restartMatch()}
                  className="h-10 px-4 bg-[#121c17] hover:bg-[#192821] border border-white/15 text-[#f4f7f5] font-mono-num text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reiniciar</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToLobby()}
                  className="h-10 px-4 bg-[#241114] hover:bg-[#33171b] border border-[#ef4444]/40 text-[#fecaca] font-mono-num text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TELA DE VITÓRIA / DERROTA ==================== */}
      {(phase === 'victory' || phase === 'defeat') && hud?.summary && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#05070a]/86">
          <div className="w-full max-w-[520px] bg-[#0a0d12] border border-white/20 p-7 shadow-2xl animate-modal-enter">
            <div className="font-mono-num text-[11px] uppercase tracking-[0.2em] text-[#8fa397]">
              RELATÓRIO DE {MAPS[hud.summary.mapId].name.toUpperCase()}
            </div>
            <h2
              className="mt-1 font-display text-3xl font-bold"
              style={{ color: hud.summary.victory ? '#d4a94e' : '#ef4444' }}
            >
              {hud.summary.victory ? 'Soberano Derrotado' : 'Caída no Abismo'}
            </h2>
            <p className="mt-1.5 text-sm text-[#a6b6ac]">
              {hud.summary.victory
                ? 'As trevas recuaram e o poder do Abismo agora serve a você.'
                : 'As hordas prevaleceram desta vez. Reagrupe e tente uma nova estratégia.'}
            </p>

            {/* Unlocks Banner */}
            {(hud.summary.newlyUnlockedMap || hud.summary.newlyUnlockedRelic) && (
              <div className="mt-4 bg-[#101824] border border-[#38bdf8]/60 p-3.5 space-y-1.5">
                <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#38bdf8]">
                  RECOMPENSA DESBLOQUEADA!
                </div>
                {hud.summary.newlyUnlockedMap && (
                  <div className="text-xs font-semibold text-[#f8faf9] flex items-center gap-1.5">
                    <Snowflake className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span>Novo Mapa Liberado: {MAPS[hud.summary.newlyUnlockedMap].name}</span>
                  </div>
                )}
                {hud.summary.newlyUnlockedRelic && (
                  <div className="text-xs font-semibold text-[#d4a94e] flex items-center gap-1.5">
                    <Feather className="w-3.5 h-3.5 text-[#d4a94e]" />
                    <span>
                      Nova Relíquia Equipada: {RELICS[hud.summary.newlyUnlockedRelic].name} (
                      {RELICS[hud.summary.newlyUnlockedRelic].bonusText})
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="bg-[#0e1218] border border-white/12 p-3">
                <div className="font-mono-num text-[9px] uppercase tracking-wider text-[#8fa397]">
                  TEMPO
                </div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#f8faf9]">
                  {formatClock(hud.summary.timeSurvived)}
                </div>
              </div>
              <div className="bg-[#0e1218] border border-white/12 p-3">
                <div className="font-mono-num text-[9px] uppercase tracking-wider text-[#8fa397]">
                  ABATES
                </div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#f8faf9]">
                  {hud.summary.kills}
                </div>
              </div>
              <div className="bg-[#0e1218] border border-white/12 p-3">
                <div className="font-mono-num text-[9px] uppercase tracking-wider text-[#8fa397]">
                  BAÚS / OBJ
                </div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#d4a94e]">
                  {hud.summary.chestsOpened} / {hud.summary.objectivesCompleted}
                </div>
              </div>
            </div>

            {hud.summary.evolvedWeapons.length > 0 && (
              <div className="mt-3.5 bg-[#17130a] border border-[#d4a94e]/45 p-3">
                <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#d4a94e]">
                  EVOLUÇÃO DESPERTADA
                </div>
                <div className="mt-1 text-xs font-medium text-[#f8faf9]">
                  {hud.summary.evolvedWeapons.join(' · ')}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              {hud.summary.newlyUnlockedMap && (
                <button
                  type="button"
                  onClick={() => {
                    const nextMap = hud.summary?.newlyUnlockedMap ?? undefined;
                    engineRef.current?.restartMatch(nextMap);
                  }}
                  className="flex-1 h-11 px-4 bg-[#38bdf8] hover:bg-[#60cdfc] text-[#05070a] font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Snowflake className="w-4 h-4" />
                  <span>Ir para Ruínas Astrais</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.restartMatch()}
                className="flex-1 h-11 px-4 bg-[#d4a94e] hover:bg-[#e4bc62] text-[#090b0f] font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Jogar Novamente</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToLobby()}
                className="h-11 px-4 bg-[#141a22] hover:bg-[#1c2430] border border-white/15 text-[#f4f7f5] font-mono-num text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Início</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
