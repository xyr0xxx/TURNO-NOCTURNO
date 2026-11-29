import {
  MUSIC_BOX_COOLDOWN_SECONDS,
  MUSIC_BOX_DURATION_SECONDS,
  resolveMusicBoxTarget,
} from '../game/gameState';
import {
  BUILDING_MAP_CONFIG,
  CAMERA_ROOM_LIST,
  getUniqueMapEdges,
} from '../game/mapConfig';
import type {
  AnimatronicBehaviorProfile,
  AnimatronicMode,
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  HudSnapshot,
} from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  onToggleDoor: (side: DoorSide) => void;
  onToggleLight: (side: DoorSide) => void;
  onActivateMusicBox: () => void;
  onToggleVentSeal: (side: DoorSide) => void;
  onToggleMonitor: () => void;
  onSelectCamera: (id: CameraFeedId) => void;
  onToggleMute: () => void;
  onToggleDebug: () => void;
  onSetAggressiveness: (level: number, animatronicId?: string) => void;
  onPause: () => void;
}

const MAP_EDGES = getUniqueMapEdges();

const MODE_LABELS: Record<AnimatronicMode, { label: string; colorClass: string }> = {
  idle: { label: 'IDLE', colorClass: 'text-[#d6d2c4] border-[#4b5563]' },
  walking: { label: 'CAMINO', colorClass: 'text-[#fbbf24] border-[#d97706]' },
  frozen: { label: 'CONGEL', colorClass: 'text-[#7dd3fc] border-[#0284c7]' },
  at_door: { label: 'PUERTA', colorClass: 'text-[#fb7185] border-[#e11d48]' },
  in_vent: { label: 'DUCTO', colorClass: 'text-[#fb923c] border-[#ea580c] bg-[#431407]' },
  attacking: { label: 'ATAQUE', colorClass: 'text-[#fecdd3] bg-[#9f1239] border-[#f43f5e]' },
};

const BEHAVIOR_BADGES: Record<AnimatronicBehaviorProfile, { label: string; cls: string }> = {
  standard: { label: 'ESTÁNDAR', cls: 'text-[#d6d2c4] bg-[#1c212b] border-[#3b4250]' },
  unseen_stalker: { label: 'NO MIRAR', cls: 'text-[#d8b4fe] bg-[#2a153d] border-[#7e22ce]' },
  vent_prefer: { label: 'DUCTOS', cls: 'text-[#86efac] bg-[#102e1d] border-[#15803d]' },
  lure_light_reactive: { label: 'LUZ/SEÑUELO', cls: 'text-[#fde68a] bg-[#36240c] border-[#b45309]' },
};

const VARIANT_INITIALS: Record<AnimatronicVariant, string> = {
  corvus: 'C',
  vesper: 'V',
  umbra: 'U',
  skitter: 'S',
  lumen: 'L',
};

export function GameHUD({
  hud,
  onToggleDoor,
  onToggleLight,
  onActivateMusicBox,
  onToggleVentSeal,
  onToggleMonitor,
  onSelectCamera,
  onToggleMute,
  onToggleDebug,
  onSetAggressiveness,
  onPause,
}: GameHUDProps) {
  const activeNode = BUILDING_MAP_CONFIG[hud.activeCamera];
  const officeNode = BUILDING_MAP_CONFIG.OFFICE;
  const isAttacking = hud.animatronics.some((a) => a.mode === 'attacking');

  const ventAlertAnim = hud.animatronics.find((a) => a.mode === 'in_vent');
  const ventAlertSide = ventAlertAnim?.ventBranch ?? null;
  const ventSealedCorrectly = ventAlertSide !== null && hud.sealedVent === ventAlertSide;

  const musicActive = hud.musicBoxActiveTimer > 0 && hud.musicBoxRoom !== null;
  const musicRecharging = !musicActive && hud.musicBoxCooldown > 0;
  const musicTargetRoom = musicActive && hud.musicBoxRoom
    ? hud.musicBoxRoom
    : resolveMusicBoxTarget(hud.activeCamera, hud.monitorOpen);
  const musicTargetCode = BUILDING_MAP_CONFIG[musicTargetRoom].code;
  const musicFillPct = musicActive
    ? (hud.musicBoxActiveTimer / MUSIC_BOX_DURATION_SECONDS) * 100
    : musicRecharging
      ? ((MUSIC_BOX_COOLDOWN_SECONDS - hud.musicBoxCooldown) / MUSIC_BOX_COOLDOWN_SECONDS) * 100
      : 100;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* CRT scanlines + flicker border + Camera Name & Hour Banner when Monitor is open */}
      {hud.monitorOpen && (
        <div
          className="fixed inset-0 pointer-events-none crt-scanlines cctv-frame-flicker border-[6px] border-[#1b2920]/90"
          aria-hidden="true"
        >
          <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#070d09]/92 border border-[#326140] px-4 py-1.5 rounded text-center">
            <div className="text-xs font-mono font-bold text-[#8cf2aa] tracking-widest uppercase tabular-nums">
              REC · {activeNode.code} — {activeNode.name} · {hud.hourLabel}
            </div>
            <div className="text-[10px] font-mono text-[#69a67d] tracking-wider uppercase">
              {activeNode.zone}
            </div>
          </div>
        </div>
      )}

      {/* Vent intrusion audio/visual warning strip */}
      {ventAlertSide && !isAttacking && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded border font-mono text-[11px] font-extrabold tracking-wider uppercase whitespace-nowrap shadow-lg ${
            hud.monitorOpen ? 'top-16' : 'top-3'
          } ${
            ventSealedCorrectly
              ? 'bg-[#09291a]/95 border-[#34d399] text-[#a7f3d0]'
              : 'bg-[#361006]/95 border-[#fb923c] text-[#fed7aa]'
          }`}
        >
          {ventSealedCorrectly
            ? `DUCTO ${ventAlertSide === 'left' ? 'IZQ' : 'DER'} SELLADO · CONTENIDO`
            : `⚠ ALERTA DUCTO ${ventAlertSide === 'left' ? 'IZQUIERDO' : 'DERECHO'} · ¡SELLA AHORA!`}
        </div>
      )}

      {/* TOP BAR: Hour / Night + Debug Inspector on left, Audio / Debug / Pause on right */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex flex-col gap-2 items-start">
          <div className="bg-[#090b0f]/82 border border-[#2b303a] px-3.5 py-2 rounded">
            <div className="text-[10px] font-mono tracking-[0.22em] text-[#98a0ad] uppercase">
              Noche {hud.night}
            </div>
            <div className="text-xl sm:text-2xl font-mono font-extrabold text-[#f0ead8] tabular-nums leading-tight">
              {hud.hourLabel}
            </div>
          </div>

          {/* Modo Debug: ubicacion, comportamiento, objetivo, espera y agresividad de los 5 animatronicos */}
          {hud.debugMode && (
            <section
              aria-label="Panel debug de animatrónicos"
              className="pointer-events-auto fixed top-[74px] left-3 sm:left-4 z-20 bg-[#080b10]/94 border border-[#c98b32]/85 rounded px-2 py-1.5 w-[274px] sm:w-[310px] max-h-[248px] overflow-y-auto shadow-xl"
            >
              <div className="flex items-center justify-between text-[8px] font-mono font-bold tracking-[0.14em] text-[#f2ca7e] uppercase mb-1">
                <span>DEBUG · 5 ANIMATRÓNICOS</span>
                <span className="text-[#98a2b3] tabular-nums">{hud.animatronics.length} NODOS</span>
              </div>
              <div className="space-y-1">
                {hud.animatronics.map((anim) => {
                  const roomCfg = BUILDING_MAP_CONFIG[anim.currentRoom];
                  const targetCfg = anim.targetRoom
                    ? BUILDING_MAP_CONFIG[anim.targetRoom]
                    : null;
                  const modeMeta = MODE_LABELS[anim.mode];
                  const behaviorMeta = BEHAVIOR_BADGES[anim.behavior];
                  const statusMetric =
                    anim.mode === 'frozen'
                      ? `C:${anim.freezeTimer.toFixed(1)}s`
                      : anim.mode === 'in_vent'
                        ? `D:${Math.round(anim.ventProgress * 100)}%`
                        : anim.mode === 'walking'
                          ? `${Math.round(anim.walkProgress * 100)}%`
                          : `${anim.waitTimer.toFixed(1)}s`;
                  return (
                    <div
                      key={anim.id}
                      className="text-[8.5px] font-mono text-[#e2ded1] border-t border-[#232934] pt-1 first:border-t-0 first:pt-0 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-bold text-[#f4efe2] truncate">{anim.name}</span>
                          <span
                            className={`px-1 py-0.5 rounded-xs border text-[7px] font-bold leading-none shrink-0 ${behaviorMeta.cls}`}
                          >
                            {behaviorMeta.label}
                          </span>
                        </div>
                        <span
                          className={`px-1 py-0.5 rounded-xs border text-[7.5px] font-bold leading-none shrink-0 ${modeMeta.colorClass}`}
                        >
                          {modeMeta.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[8px] text-[#b8c0cc] tabular-nums leading-none">
                        <span className="truncate">
                          <strong className="text-[#ffad52]">
                            {roomCfg.code.replace('CAM ', '')}
                          </strong>
                          {targetCfg && (
                            <span className="text-[#fbbf24]">
                              →{targetCfg.code.replace('CAM ', '')}
                            </span>
                          )}
                          {anim.doorSide && (
                            <span className="text-[#fb7185]">
                              {' '}
                              [{anim.doorSide === 'left' ? 'PtaI' : 'PtaD'}]
                            </span>
                          )}
                          {anim.mode === 'in_vent' && anim.ventBranch && (
                            <span className="text-[#fb923c]">
                              {' '}
                              [Duct {anim.ventBranch === 'left' ? 'I' : 'D'}]
                            </span>
                          )}
                          <span className="text-[#8e98aa]"> · {statusMetric}</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[#98a2b3]">A:{anim.aggressiveness}</span>
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onSetAggressiveness(Math.max(0, anim.aggressiveness - 2), anim.id);
                            }}
                            aria-label={`Reducir agresividad de ${anim.name}`}
                            className="w-5 h-5 rounded-xs bg-[#171c24] border border-[#3a4250] text-[#e5e2d8] font-bold cursor-pointer"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onSetAggressiveness(Math.min(20, anim.aggressiveness + 2), anim.id);
                            }}
                            aria-label={`Aumentar agresividad de ${anim.name}`}
                            className="w-5 h-5 rounded-xs bg-[#171c24] border border-[#3a4250] text-[#e5e2d8] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Yaw Orientation Indicator + Utility Icon Buttons */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {!hud.monitorOpen && (
            <div
              className="hidden sm:flex items-center gap-1.5 bg-[#090b0f]/82 border border-[#2b303a] px-2.5 h-11 rounded"
              aria-hidden="true"
            >
              <span className="text-[10px] font-mono text-[#7a8290]">IZQ</span>
              <div className="w-16 h-1.5 bg-[#1b2028] rounded relative overflow-hidden">
                <div
                  className="w-2.5 h-full bg-[#c98b32] rounded absolute top-0 transition-transform duration-75"
                  style={{
                    left: '50%',
                    transform: `translateX(calc(-50% + ${hud.yawNormalized * 24}px))`,
                  }}
                />
              </div>
              <span className="text-[10px] font-mono text-[#7a8290]">DER</span>
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDebug();
            }}
            aria-label="Alternar modo debug"
            aria-pressed={hud.debugMode}
            className={`h-11 px-2.5 rounded border font-mono text-[11px] font-bold tracking-wider uppercase cursor-pointer transition-colors ${
              hud.debugMode
                ? 'bg-[#3d280f] border-[#e8a33a] text-[#ffe1ad]'
                : 'bg-[#090b0f]/85 border-[#2f3540] hover:border-[#c98b32] text-[#a6aebc]'
            }`}
          >
            DBG
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Activar audio' : 'Silenciar audio'}
            className="w-11 h-11 rounded bg-[#090b0f]/85 border border-[#2f3540] hover:border-[#c98b32] text-[#d6d2c4] flex items-center justify-center cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current stroke-2" aria-hidden="true">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              {hud.muted ? (
                <path d="M22 9l-6 6M16 9l6 6" />
              ) : (
                <path d="M15.5 8.5a5 5 0 010 7" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pausar juego"
            className="w-11 h-11 rounded bg-[#090b0f]/85 border border-[#2f3540] hover:border-[#c98b32] text-[#d6d2c4] flex items-center justify-center cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* MIDDLE ROW: Ergonomic Landscape Left & Right Door/Light Thumb Switches */}
      {!hud.monitorOpen && !isAttacking && (
        <div className="relative z-10 flex items-center justify-between px-0.5 sm:px-1">
          <div className="pointer-events-auto flex flex-col gap-2 bg-[#090b0f]/78 border border-[#2a2f38] p-1.5 rounded">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleDoor('left');
              }}
              aria-label="Puerta izquierda"
              aria-pressed={hud.leftDoorClosed}
              aria-disabled={hud.overheatLockout || hud.leftDoorCooldown > 0}
              className={`min-w-[74px] h-12 px-2.5 rounded font-mono text-[11px] font-bold tracking-wider uppercase border transition-colors cursor-pointer flex flex-col items-center justify-center ${
                hud.overheatLockout
                  ? 'bg-[#3b2510] border-[#d97706] text-[#fed7aa] opacity-85'
                  : hud.leftDoorCooldown > 0
                    ? 'bg-[#222730] border-[#64748b] text-[#cbd5e1] opacity-85'
                    : hud.leftDoorClosed
                      ? 'bg-[#1b4d2b] border-[#3fd16e] text-[#e5ffe9]'
                      : 'bg-[#3d1717] border-[#a83232] text-[#f5d5d5]'
              }`}
            >
              <span>PUERTA</span>
              <span className="text-[9px] opacity-90 tabular-nums">
                {hud.overheatLockout
                  ? `BLOQ ${hud.leftDoorCooldown.toFixed(1)}s`
                  : hud.leftDoorCooldown > 0
                    ? `ESPERA ${hud.leftDoorCooldown.toFixed(1)}s`
                    : hud.leftDoorClosed
                      ? 'CERRADA'
                      : 'ABIERTA'}
              </span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleLight('left');
              }}
              aria-label="Luz pasillo izquierdo"
              aria-pressed={hud.leftLightOn}
              className={`min-w-[74px] h-11 px-2.5 rounded font-mono text-[11px] font-bold tracking-wider uppercase border transition-colors cursor-pointer flex flex-col items-center justify-center ${
                hud.leftLightOn
                  ? 'bg-[#d9e5f7] border-[#ffffff] text-[#090b0f]'
                  : 'bg-[#181c22] border-[#3b424f] text-[#b4bcc9]'
              }`}
            >
              <span>{hud.leftLightOn ? 'LUZ ON' : 'LUZ IZQ'}</span>
              {hud.leftLightOn && <span className="text-[8px] font-extrabold text-[#9a3412]">RUIDO</span>}
            </button>
          </div>

          <div className="pointer-events-auto flex flex-col gap-2 bg-[#090b0f]/78 border border-[#2a2f38] p-1.5 rounded">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleDoor('right');
              }}
              aria-label="Puerta derecha"
              aria-pressed={hud.rightDoorClosed}
              aria-disabled={hud.overheatLockout || hud.rightDoorCooldown > 0}
              className={`min-w-[74px] h-12 px-2.5 rounded font-mono text-[11px] font-bold tracking-wider uppercase border transition-colors cursor-pointer flex flex-col items-center justify-center ${
                hud.overheatLockout
                  ? 'bg-[#3b2510] border-[#d97706] text-[#fed7aa] opacity-85'
                  : hud.rightDoorCooldown > 0
                    ? 'bg-[#222730] border-[#64748b] text-[#cbd5e1] opacity-85'
                    : hud.rightDoorClosed
                      ? 'bg-[#1b4d2b] border-[#3fd16e] text-[#e5ffe9]'
                      : 'bg-[#3d1717] border-[#a83232] text-[#f5d5d5]'
              }`}
            >
              <span>PUERTA</span>
              <span className="text-[9px] opacity-90 tabular-nums">
                {hud.overheatLockout
                  ? `BLOQ ${hud.rightDoorCooldown.toFixed(1)}s`
                  : hud.rightDoorCooldown > 0
                    ? `ESPERA ${hud.rightDoorCooldown.toFixed(1)}s`
                    : hud.rightDoorClosed
                      ? 'CERRADA'
                      : 'ABIERTA'}
              </span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleLight('right');
              }}
              aria-label="Luz pasillo derecho"
              aria-pressed={hud.rightLightOn}
              className={`min-w-[74px] h-11 px-2.5 rounded font-mono text-[11px] font-bold tracking-wider uppercase border transition-colors cursor-pointer flex flex-col items-center justify-center ${
                hud.rightLightOn
                  ? 'bg-[#d9e5f7] border-[#ffffff] text-[#090b0f]'
                  : 'bg-[#181c22] border-[#3b424f] text-[#b4bcc9]'
              }`}
            >
              <span>{hud.rightLightOn ? 'LUZ ON' : 'LUZ DER'}</span>
              {hud.rightLightOn && <span className="text-[8px] font-extrabold text-[#9a3412]">RUIDO</span>}
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM BAR: Power & Heat left | Monitor + Music Box center | Vent Duct Seals + Minimap right */}
      <div className="relative z-10 flex items-end justify-between gap-1.5 sm:gap-2 min-w-0">
        <div className="flex items-end gap-1.5 shrink-0">
          <div className="bg-[#090b0f]/85 border border-[#2b303a] px-2 sm:px-2.5 py-1.5 rounded">
            <div className="text-[9px] font-mono tracking-wider text-[#98a0ad] uppercase">
              Energía
            </div>
            <div className="text-xs font-mono font-extrabold text-[#5ee68e] tracking-wider whitespace-nowrap">
              ∞ ILIMITADA
            </div>
          </div>

          <div
            className={`bg-[#090b0f]/85 border px-2 sm:px-2.5 py-1.5 rounded min-w-[92px] sm:min-w-[100px] ${
              hud.overheatLockout
                ? 'border-[#ef4444]'
                : hud.doorOverheat >= 70
                  ? 'border-[#d97706]'
                  : 'border-[#2b303a]'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-[9px] font-mono uppercase">
              <span className="text-[#98a0ad]">Calor pta</span>
              <span
                className={`font-bold tabular-nums ${
                  hud.overheatLockout
                    ? 'text-[#f87171]'
                    : hud.doorOverheat >= 70
                      ? 'text-[#fbbf24]'
                      : 'text-[#d6d2c4]'
                }`}
              >
                {hud.overheatLockout ? 'SOBREC.' : `${hud.doorOverheat}%`}
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#1b2028] rounded mt-1.5 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  hud.overheatLockout || hud.doorOverheat >= 75
                    ? 'bg-[#ef4444]'
                    : hud.doorOverheat >= 45
                      ? 'bg-[#f59e0b]'
                      : 'bg-[#38bdf8]'
                }`}
                style={{ width: `${Math.max(4, Math.min(100, hud.doorOverheat))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Center action strip: Monitor CCTV + Sound Lure (Music Box) */}
        {!isAttacking && (
          <div className="pointer-events-auto flex items-end gap-1.5 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMonitor();
              }}
              aria-label={hud.monitorOpen ? 'Cerrar monitor de cámaras' : 'Abrir monitor de cámaras'}
              aria-pressed={hud.monitorOpen}
              className={`h-11 px-2.5 sm:px-3.5 rounded border font-mono text-[11px] font-bold tracking-[0.12em] uppercase transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                hud.monitorOpen
                  ? 'bg-[#1c3324] border-[#4be38e] text-[#d5f5df]'
                  : 'bg-[#12161d]/90 border-[#424b59] hover:border-[#c98b32] text-[#e5e2d8]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2 shrink-0" aria-hidden="true">
                <rect x="2" y="4" width="20" height="14" rx="2" />
                <path d="M8 21h8M12 18v3" />
              </svg>
              <span>{hud.monitorOpen ? 'Cerrar CCTV' : 'Monitor CCTV'}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onActivateMusicBox();
              }}
              aria-label="Activar señuelo caja de música"
              aria-disabled={musicActive || musicRecharging}
              className={`relative overflow-hidden h-11 min-w-[116px] sm:min-w-[126px] px-2 rounded border font-mono uppercase transition-colors cursor-pointer flex flex-col items-center justify-center ${
                musicActive
                  ? 'bg-[#2b240c] border-[#facc15] text-[#fef08a]'
                  : musicRecharging
                    ? 'bg-[#151821]/92 border-[#3b4454] text-[#9aa5b5] opacity-90'
                    : 'bg-[#122229]/92 border-[#38bdf8] hover:border-[#7dd3fc] text-[#e0f2fe]'
              }`}
            >
              <span className="text-[10px] font-bold tracking-wider leading-none whitespace-nowrap">
                ♪ MÚSICA · {musicTargetCode}
              </span>
              <span className="text-[9px] font-bold tabular-nums mt-0.5 leading-none">
                {musicActive
                  ? `ACTIVA ${hud.musicBoxActiveTimer.toFixed(1)}s`
                  : musicRecharging
                    ? `RECARGA ${hud.musicBoxCooldown.toFixed(1)}s`
                    : 'SEÑUELO LISTO'}
              </span>
              <span
                className="absolute bottom-0 left-0 h-1 bg-black/40 w-full"
                aria-hidden="true"
              >
                <span
                  className={`block h-full transition-all duration-100 ${
                    musicActive
                      ? 'bg-[#facc15]'
                      : musicRecharging
                        ? 'bg-[#64748b]'
                        : 'bg-[#38bdf8]'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, musicFillPct))}%` }}
                />
              </span>
            </button>
          </div>
        )}

        {/* Right column: Vent Duct Seal Switches + Interactive 8-Room Connected Minimap */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {!isAttacking && (
            <div
              className="pointer-events-auto flex items-center gap-1 bg-[#090b0f]/88 border border-[#2b303a] p-1 rounded"
              role="group"
              aria-label="Sellado de ductos de ventilación"
            >
              {(['left', 'right'] as DoorSide[]).map((side) => {
                const isSealed = hud.sealedVent === side;
                const hasAlert = ventAlertSide === side && !isSealed;
                return (
                  <button
                    key={side}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleVentSeal(side);
                    }}
                    aria-label={
                      side === 'left'
                        ? 'Sellar ducto de ventilación izquierdo'
                        : 'Sellar ducto de ventilación derecho'
                    }
                    aria-pressed={isSealed}
                    className={`h-11 min-w-[70px] sm:min-w-[76px] px-2 rounded border font-mono uppercase transition-colors cursor-pointer flex flex-col items-center justify-center ${
                      isSealed
                        ? 'bg-[#113d28] border-[#34d399] text-[#d1fae5]'
                        : hasAlert
                          ? 'bg-[#4d1a08] border-[#fb923c] text-[#ffedd5]'
                          : 'bg-[#141820] border-[#374151] hover:border-[#c98b32] text-[#b4bcc9]'
                    }`}
                  >
                    <span className="text-[9px] sm:text-[10px] font-bold leading-none whitespace-nowrap">
                      {side === 'left' ? 'DUCTO IZQ' : 'DUCTO DER'}
                    </span>
                    <span className="text-[8px] font-bold mt-0.5 leading-none">
                      {isSealed ? 'SELLADO' : hasAlert ? '⚠ ALERTA' : 'ABIERTO'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {hud.monitorOpen && (
            <div
              className="pointer-events-auto relative w-[224px] h-[148px] md:w-[264px] md:h-[172px] bg-[#060d09]/92 border-2 border-[#2f5b3d] rounded p-1.5 shadow-2xl"
              role="group"
              aria-label="Minimapa de cámaras conectadas"
            >
              {/* Connection lines drawn from mapConfig.ts */}
              <svg
                viewBox="0 0 100 90"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                {MAP_EDGES.map(([aId, bId]) => {
                  const a = BUILDING_MAP_CONFIG[aId].minimap;
                  const b = BUILDING_MAP_CONFIG[bId].minimap;
                  const ax = a.x + a.w / 2;
                  const ay = a.y + a.h / 2;
                  const bx = b.x + b.w / 2;
                  const by = b.y + b.h / 2;
                  return (
                    <line
                      key={`${aId}-${bId}`}
                      x1={ax}
                      y1={ay}
                      x2={bx}
                      y2={by}
                      stroke="#2a5738"
                      strokeWidth="1.2"
                      strokeDasharray="2 1.5"
                    />
                  );
                })}
              </svg>

              {/* Office marker ("TÚ") */}
              <div
                style={{
                  left: `${officeNode.minimap.x}%`,
                  top: `${officeNode.minimap.y}%`,
                  width: `${officeNode.minimap.w}%`,
                  height: `${officeNode.minimap.h}%`,
                }}
                className="absolute border border-[#c98b32] bg-[#1f1910]/90 flex items-center justify-center text-[8px] font-mono font-bold text-[#f2ca7e] rounded-xs"
              >
                TÚ
              </div>

              {/* 8 Touch Room Camera Buttons */}
              {CAMERA_ROOM_LIST.map((room) => {
                const selected = room.cameraId === hud.activeCamera;
                const lureHere = musicActive && hud.musicBoxRoom === room.cameraId;
                const ventAlertHere = room.id === 'CAM_4A' && ventAlertSide !== null;

                const animsHere = hud.debugMode
                  ? hud.animatronics.filter(
                      (a) => a.currentRoom === room.cameraId && a.mode !== 'in_vent',
                    )
                  : [];
                const animsTarget = hud.debugMode
                  ? hud.animatronics.filter(
                      (a) => a.targetRoom === room.cameraId && a.mode !== 'in_vent',
                    )
                  : [];

                const badge =
                  animsHere.length > 0
                    ? ` [${animsHere.map((a) => VARIANT_INITIALS[a.variant]).join('')}]`
                    : animsTarget.length > 0
                      ? ' →'
                      : lureHere
                        ? ' ♪'
                        : ventAlertHere
                          ? ' ⚠'
                          : '';

                const shortLabel =
                  room.id === 'CAM_2B'
                    ? 'Pas. Izq'
                    : room.id === 'CAM_3A'
                      ? 'Pas. Der'
                      : room.id === 'CAM_4A'
                        ? 'Ductos'
                        : room.name;
                return (
                  <button
                    key={room.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (room.cameraId) onSelectCamera(room.cameraId);
                    }}
                    aria-label={`${room.code} ${room.name}`}
                    aria-pressed={selected}
                    style={{
                      left: `${room.minimap.x}%`,
                      top: `${room.minimap.y}%`,
                      width: `${room.minimap.w}%`,
                      height: `${room.minimap.h}%`,
                    }}
                    className={`absolute rounded-xs border flex flex-col items-center justify-center leading-none cursor-pointer transition-colors ${
                      animsHere.length > 0
                        ? 'bg-[#451d12]/95 border-[#ff9234] text-[#ffe4c4] z-10'
                        : ventAlertHere
                          ? 'bg-[#431407]/95 border-[#fb923c] text-[#fed7aa] z-10'
                          : lureHere
                            ? 'bg-[#0e2a38]/95 border-[#38bdf8] text-[#e0f2fe] z-10'
                            : animsTarget.length > 0
                              ? 'bg-[#29220e]/95 border-[#eab308] text-[#fef08a]'
                              : selected
                                ? 'bg-[#2c7544] border-[#8cf2aa] text-[#ffffff] z-10'
                                : 'bg-[#0c1810]/95 border-[#2d573b] text-[#94cfa5] hover:border-[#68bf84]'
                    }`}
                  >
                    <span className="text-[7px] sm:text-[8px] font-mono font-extrabold">
                      {room.code.replace('CAM ', '')}
                      {badge}
                    </span>
                    <span className="text-[6px] sm:text-[7px] font-mono max-w-full px-0.5 whitespace-nowrap">
                      {shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

