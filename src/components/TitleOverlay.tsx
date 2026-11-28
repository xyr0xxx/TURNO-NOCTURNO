import { TOTAL_NIGHTS } from '../game/progression';
import type { GraphicsQuality } from '../game/types';

interface TitleOverlayProps {
  quality: GraphicsQuality;
  muted: boolean;
  savedNight: number;
  hasProgress: boolean;
  completedNights: number[];
  onContinue: () => void;
  onNewGame: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onToggleMute: () => void;
}

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Baja' },
  { id: 'medium', label: 'Media' },
  { id: 'high', label: 'Alta' },
];

export function TitleOverlay({
  quality,
  muted,
  savedNight,
  hasProgress,
  completedNights,
  onContinue,
  onNewGame,
  onChangeQuality,
  onToggleMute,
}: TitleOverlayProps) {
  const allCompleted = completedNights.includes(TOTAL_NIGHTS);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-8">
      {/* Top-right compact audio control */}
      <div className="flex justify-between items-start gap-2">
        {completedNights.length > 0 ? (
          <div className="pointer-events-auto bg-[#0e1219]/90 border border-[#3a404a] px-3 py-1.5 rounded text-[11px] font-mono text-[#e8c67c] uppercase tracking-wider">
            {allCompleted
              ? `Campaña Completada (${completedNights.length}/${TOTAL_NIGHTS} Noches)`
              : `Progreso Guardado · Noche ${savedNight} de ${TOTAL_NIGHTS}`}
          </div>
        ) : (
          <div />
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          className="pointer-events-auto h-11 px-3.5 rounded bg-[#101318]/90 border border-[#3a404a] text-[#d6d2c4] hover:border-[#d4a94e] hover:text-[#f2e8cf] transition-colors flex items-center gap-2 text-xs font-mono tracking-wider uppercase cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2" aria-hidden="true">
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            {muted ? (
              <path d="M22 9l-6 6M16 9l6 6" />
            ) : (
              <path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
            )}
          </svg>
          <span>{muted ? 'Silencio' : 'Audio'}</span>
        </button>
      </div>

      {/* Left-aligned Title Lockup over calm dark vignette region */}
      <div className="max-w-[440px] pointer-events-auto bg-[#090b0f]/88 border-l-4 border-[#c98b32] px-5 py-4 rounded-r shadow-2xl">
        {/* Bespoke SVG Title Lockup */}
        <svg
          viewBox="0 0 440 116"
          className="w-full h-auto mb-3.5"
          role="img"
          aria-label="Turno Nocturno: Vigilancia 1993"
        >
          <rect x="2" y="4" width="436" height="108" rx="4" fill="#0d1015" stroke="#363c45" strokeWidth="2" />
          <rect x="10" y="12" width="10" height="92" fill="#b87625" />
          <circle cx="410" cy="26" r="6" fill="#9e2424" />
          <text
            x="32"
            y="40"
            fill="#c9933b"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontSize="12"
            fontWeight="700"
            letterSpacing="2.2"
          >
            SECTOR 04 · ESTACIÓN DE GUARDIA
          </text>
          <text
            x="32"
            y="74"
            fill="#ece6d4"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontSize="29"
            fontWeight="800"
            letterSpacing="1.2"
          >
            TURNO NOCTURNO
          </text>
          <text
            x="32"
            y="98"
            fill="#8b94a3"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontSize="13"
            fontWeight="600"
            letterSpacing="1.6"
          >
            5 NOCHES · 12:00 AM - 6:00 AM
          </text>
        </svg>

        <div className="flex flex-wrap items-center gap-2.5 mb-3">
          <button
            type="button"
            data-start={hasProgress ? 'true' : undefined}
            disabled={!hasProgress}
            onClick={(e) => {
              e.currentTarget.blur();
              onContinue();
            }}
            className={`h-11 px-5 rounded font-mono font-extrabold text-xs tracking-widest uppercase transition-colors shadow-lg ${
              hasProgress
                ? 'bg-[#b87625] hover:bg-[#d18a32] active:bg-[#9c611b] text-[#090b0f] cursor-pointer'
                : 'bg-[#171b22] border border-[#2d333d] text-[#6d7583] cursor-not-allowed'
            }`}
          >
            {hasProgress ? `Continuar · Noche ${savedNight}` : 'Continuar'}
          </button>

          <button
            type="button"
            data-start={!hasProgress ? 'true' : undefined}
            onClick={(e) => {
              e.currentTarget.blur();
              onNewGame();
            }}
            className={`h-11 px-5 rounded font-mono font-extrabold text-xs tracking-widest uppercase transition-colors shadow-lg cursor-pointer ${
              hasProgress
                ? 'bg-[#1a2029] hover:bg-[#252d3a] border border-[#454f60] text-[#ece6d4]'
                : 'bg-[#b87625] hover:bg-[#d18a32] active:bg-[#9c611b] text-[#090b0f]'
            }`}
          >
            Nueva Partida
          </button>
        </div>

        <div className="inline-flex items-center gap-1 bg-[#0d1015] border border-[#2d333d] rounded p-1" role="group" aria-label="Calidad gráfica">
          <span className="text-[11px] font-mono text-[#8b94a3] px-2 uppercase">Calidad</span>
          {QUALITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeQuality(opt.id);
              }}
              aria-pressed={quality === opt.id}
              className={`h-8 px-2.5 rounded text-xs font-mono font-bold uppercase transition-colors cursor-pointer ${
                quality === opt.id
                  ? 'bg-[#2a313c] text-[#f2e8cf] border border-[#c98b32]'
                  : 'text-[#8b94a3] hover:text-[#d6d2c4]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Single flat control hint line */}
      <div className="flex justify-center">
        <p className="text-[11px] sm:text-xs font-mono tracking-wider text-[#9ba3b0] bg-[#07090c]/80 px-3 py-1 rounded text-center">
          Desliza horizontalmente para mirar · Toca botones de pared o controles táctiles · Espacio Monitor CCTV · Esc Pausa
        </p>
      </div>
    </div>
  );
}
