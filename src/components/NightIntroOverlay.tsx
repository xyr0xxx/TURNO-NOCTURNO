import { getNightAggressivenessProfile, TOTAL_NIGHTS } from '../game/progression';

interface NightIntroOverlayProps {
  night: number;
  remainingSeconds: number;
  onSkip: () => void;
}

const NIGHT_BRIEFS: Record<number, { title: string; subtitle: string }> = {
  1: {
    title: 'Primer Turno de Vigilancia',
    subtitle: 'Vigila las cámaras, cierra compuertas con moderación y sella los ductos al oír golpes.',
  },
  2: {
    title: 'Actividad en Aumento',
    subtitle: 'Skitter-09 y Vesper-04 frecuentan la ventilación. Usa la caja de música para alejar amenazas.',
  },
  3: {
    title: 'Presión Nocturna',
    subtitle: 'Umbra-11 avanza cuando dejas de mirarlo. No descuides el baño ni los pasillos laterales.',
  },
  4: {
    title: 'Protocolo Crítico',
    subtitle: 'Lumen-02 reacciona rápido a las luces del pasillo. Alterna sellos de ducto sin recalentar puertas.',
  },
  5: {
    title: 'Turno Final · Máxima Alerta',
    subtitle: 'Todos los animatrónicos están al límite de agresividad. Sobrevive hasta las 6:00 AM.',
  },
};

export function NightIntroOverlay({
  night,
  remainingSeconds,
  onSkip,
}: NightIntroOverlayProps) {
  const brief = NIGHT_BRIEFS[night] ?? NIGHT_BRIEFS[1];
  const profile = getNightAggressivenessProfile(night);
  const avgThreat = Math.round(
    (profile.corvus + profile.vesper + profile.umbra + profile.skitter + profile.lumen) / 5,
  );

  return (
    <div
      className="fixed inset-0 z-30 bg-[#040609]/96 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="night-intro-heading"
    >
      <div className="max-w-lg w-full border border-[#3a4250] bg-[#0a0d13] rounded p-6 sm:p-8 text-center shadow-2xl">
        <div className="text-[11px] font-mono tracking-[0.26em] text-[#c98b32] uppercase mb-2">
          Noche {night} de {TOTAL_NIGHTS} · Turno 12:00 AM – 6:00 AM
        </div>
        <h1
          id="night-intro-heading"
          className="text-2xl sm:text-3xl font-mono font-extrabold text-[#f2ece0] tracking-[0.14em] uppercase whitespace-nowrap mb-2"
        >
          12:00 AM · NOCHE {night}
        </h1>
        <div className="text-xs font-mono font-bold text-[#e2c286] uppercase tracking-wider mb-3">
          {brief.title} · Nivel de Amenaza {avgThreat}/20
        </div>
        <p className="text-xs font-mono text-[#9ea7b5] leading-relaxed mb-5">
          {brief.subtitle}
        </p>

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSkip}
            className="h-11 px-6 rounded bg-[#b87625] hover:bg-[#d18a32] text-[#090b0f] font-mono font-extrabold text-xs tracking-widest uppercase cursor-pointer"
          >
            Entrar a la Oficina ({remainingSeconds.toFixed(1)}s)
          </button>
        </div>
      </div>
    </div>
  );
}
