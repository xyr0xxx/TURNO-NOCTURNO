import { TOTAL_NIGHTS } from '../game/progression';
import type { GameOutcome, GamePhase, GraphicsQuality, RunStatsSnapshot } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  outcome: GameOutcome;
  night: number;
  quality: GraphicsQuality;
  muted: boolean;
  snapshot: RunStatsSnapshot | null;
  onResume: () => void;
  onNextNight: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onToggleMute: () => void;
}

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Baja' },
  { id: 'medium', label: 'Media' },
  { id: 'high', label: 'Alta' },
];

export function StatusModal({
  phase,
  outcome,
  night,
  quality,
  muted,
  snapshot,
  onResume,
  onNextNight,
  onRestart,
  onReturnTitle,
  onChangeQuality,
  onToggleMute,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isVictory = phase === 'gameover' && outcome === 'victory';
  const isJumpscare = phase === 'gameover' && outcome === 'jumpscare';
  const currentNight = snapshot?.night ?? night;
  const hasNextNight = isVictory && currentNight < TOTAL_NIGHTS;
  const isCampaignComplete = isVictory && currentNight >= TOTAL_NIGHTS;
  const attackerLabel = (snapshot?.attackerName ?? 'Corvus-07').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-30 bg-[#05070a]/84 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div
        className={`w-full max-w-md bg-[#0e1117] border-2 rounded p-5 sm:p-6 shadow-2xl ${
          isJumpscare
            ? 'border-[#a82424]'
            : isVictory
              ? 'border-[#3fd16e]'
              : 'border-[#363d49]'
        }`}
      >
        <div
          className={`text-[11px] font-mono tracking-[0.22em] uppercase mb-1 ${
            isJumpscare
              ? 'text-[#f87171]'
              : isVictory
                ? 'text-[#5ee68e]'
                : 'text-[#c98b32]'
          }`}
        >
          {phase === 'paused'
            ? `Sistema en Espera · Noche ${currentNight}/${TOTAL_NIGHTS}`
            : isJumpscare
              ? `Derrota · Noche ${currentNight} de ${TOTAL_NIGHTS}`
              : isCampaignComplete
                ? `Campaña Completada · ${TOTAL_NIGHTS}/${TOTAL_NIGHTS} Noches`
                : `Noche ${currentNight} de ${TOTAL_NIGHTS} Superada`}
        </div>
        <h2
          id="status-modal-title"
          className="text-xl sm:text-2xl font-mono font-extrabold text-[#f2ece0] tracking-wide mb-4"
        >
          {phase === 'paused'
            ? 'PAUSA'
            : isJumpscare
              ? `¡${attackerLabel} TE ATRAPÓ!`
              : isCampaignComplete
                ? '¡6:00 AM — 5 NOCHES COMPLETADAS!'
                : `¡6:00 AM — NOCHE ${currentNight} COMPLETADA!`}
        </h2>

        {phase === 'gameover' && snapshot && (
          <div className="grid grid-cols-3 gap-2.5 mb-5">
            <div className="bg-[#141922] border border-[#29303d] rounded p-2.5">
              <div className="text-[10px] font-mono text-[#8b94a3] uppercase">Noche</div>
              <div className="text-lg font-mono font-bold text-[#f2ece0] tabular-nums">
                {snapshot.night}/{TOTAL_NIGHTS}
              </div>
            </div>
            <div className="bg-[#141922] border border-[#29303d] rounded p-2.5">
              <div className="text-[10px] font-mono text-[#8b94a3] uppercase">Hora</div>
              <div className="text-lg font-mono font-bold text-[#5ee68e] tabular-nums">
                {snapshot.hourReached}
              </div>
            </div>
            <div className="bg-[#141922] border border-[#29303d] rounded p-2.5">
              <div className="text-[10px] font-mono text-[#8b94a3] uppercase">Puertas / Cam</div>
              <div className="text-lg font-mono font-bold text-[#f2ece0] tabular-nums">
                {snapshot.doorToggles}/{snapshot.cameraSwitches}
              </div>
            </div>
          </div>
        )}

        {phase === 'paused' && (
          <div className="space-y-3 mb-5">
            <div className="flex items-center justify-between bg-[#141922] border border-[#29303d] rounded p-2.5">
              <span className="text-xs font-mono text-[#c8c4b4] uppercase">Calidad Gráfica</span>
              <div className="flex gap-1">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeQuality(opt.id)}
                    aria-pressed={quality === opt.id}
                    className={`h-8 px-2.5 rounded text-xs font-mono font-bold uppercase cursor-pointer ${
                      quality === opt.id
                        ? 'bg-[#2a313c] text-[#f2e8cf] border border-[#c98b32]'
                        : 'text-[#8b94a3] hover:text-[#e5e2d8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between bg-[#141922] border border-[#29303d] rounded p-2.5">
              <span className="text-xs font-mono text-[#c8c4b4] uppercase">Audio Ambiental</span>
              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={!muted}
                className="h-8 px-3 rounded bg-[#1e242e] border border-[#3a4250] text-xs font-mono font-bold text-[#f2ece0] uppercase cursor-pointer"
              >
                {muted ? 'Silenciado' : 'Activo'}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          {phase === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="flex-1 h-11 px-4 rounded bg-[#b87625] hover:bg-[#d18a32] text-[#090b0f] font-mono font-extrabold text-xs tracking-wider uppercase cursor-pointer"
            >
              Reanudar
            </button>
          )}

          {hasNextNight && (
            <button
              type="button"
              data-start="true"
              onClick={onNextNight}
              className="flex-1 h-11 px-4 rounded bg-[#2c9e54] hover:bg-[#38b865] text-[#050a07] font-mono font-extrabold text-xs tracking-wider uppercase cursor-pointer whitespace-nowrap"
            >
              Siguiente Noche ({currentNight + 1}/{TOTAL_NIGHTS})
            </button>
          )}

          {(!isVictory || isCampaignComplete) && (
            <button
              type="button"
              data-start={phase === 'gameover' ? 'true' : undefined}
              onClick={onRestart}
              className={`flex-1 h-11 px-4 rounded font-mono font-extrabold text-xs tracking-wider uppercase cursor-pointer whitespace-nowrap ${
                phase === 'gameover'
                  ? 'bg-[#b87625] hover:bg-[#d18a32] text-[#090b0f]'
                  : 'bg-[#1c222b] hover:bg-[#272f3b] border border-[#3a4250] text-[#ece6d4]'
              }`}
            >
              {isCampaignComplete ? `Rejugar Noche ${currentNight}` : `Reintentar Noche ${currentNight}`}
            </button>
          )}

          <button
            type="button"
            onClick={onReturnTitle}
            className="h-11 px-4 rounded bg-[#141820] hover:bg-[#1e242e] border border-[#2f3642] text-[#a7afbd] font-mono font-bold text-xs tracking-wider uppercase cursor-pointer"
          >
            Menú
          </button>
        </div>
      </div>
    </div>
  );
}
