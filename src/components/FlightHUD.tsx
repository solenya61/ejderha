import { useRef, useState } from 'react';
import {
  Camera,
  CloudLightning,
  Flame,
  Moon,
  Pause,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
  Wind,
  X,
  Feather,
  ChevronsUp,
} from 'lucide-react';
import { AtmosphereId, CameraModeId, HudSnapshot } from '../game/types';
import { ATMOSPHERE_LIST } from '../game/atmospheres';
import { TouchJoystick } from './TouchJoystick';

interface FlightHUDProps {
  hud: HudSnapshot;
  atmosphere: AtmosphereId;
  cameraMode: CameraModeId;
  muted: boolean;
  buildVersion: string;
  onSelectAtmosphere: (id: AtmosphereId) => void;
  onSelectCamera: (id: CameraModeId) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onJoystick: (x: number, y: number) => void;
  onBoost: (held: boolean) => void;
  onGlide: (held: boolean) => void;
  onFlap: () => void;
  onFire: () => void;
  onLookOffset: (x: number, y: number) => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraModeId; label: string }> = [
  { id: 'cinematic', label: 'Sinematik' },
  { id: 'wide', label: 'Geniş' },
  { id: 'close', label: 'Yakın' },
];

function AtmosphereIcon({ id }: { id: AtmosphereId }) {
  if (id === 'golden') return <Sunrise className="w-4 h-4 shrink-0" />;
  if (id === 'day') return <Sun className="w-4 h-4 shrink-0" />;
  if (id === 'storm') return <CloudLightning className="w-4 h-4 shrink-0" />;
  return <Moon className="w-4 h-4 shrink-0" />;
}

export function FlightHUD({
  hud,
  atmosphere,
  cameraMode,
  muted,
  buildVersion,
  onSelectAtmosphere,
  onSelectCamera,
  onToggleMute,
  onPause,
  onJoystick,
  onBoost,
  onGlide,
  onFlap,
  onFire,
  onLookOffset,
}: FlightHUDProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boostHeld, setBoostHeld] = useState(false);
  const [glideHeld, setGlideHeld] = useState(false);

  // Subtle camera-look drag over empty sky area
  const dragRef = useRef<{ id: number; startX: number; startY: number } | null>(null);

  const handleSkyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || dragRef.current) return;
    dragRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSkyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.id !== e.pointerId) return;
    const dx = (e.clientX - dragRef.current.startX) / 140;
    const dy = (e.clientY - dragRef.current.startY) / 140;
    onLookOffset(-dx, -dy);
  };

  const handleSkyPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.id !== e.pointerId) return;
    dragRef.current = null;
    onLookOffset(0, 0);
  };

  return (
    <div
      className="touch-surface pointer-events-none fixed inset-0 z-10 flex flex-col justify-between"
      onPointerDown={handleSkyPointerDown}
      onPointerMove={handleSkyPointerMove}
      onPointerUp={handleSkyPointerEnd}
      onPointerCancel={handleSkyPointerEnd}
      style={{
        paddingTop: 'max(14px, env(safe-area-inset-top))',
        paddingBottom: 'max(18px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Top Perimeter Row: Minimal Numeric Readout (Left) + Utility Icons (Right) */}
      <div className="pointer-events-none flex items-start justify-between gap-4">
        {/* Speed & Altitude + Slender Stamina Bar */}
        <div
          className="pointer-events-none rounded-lg px-3.5 py-2.5"
          style={{
            backgroundColor: 'rgba(14, 20, 28, 0.62)',
            border: '1px solid rgba(243, 237, 226, 0.16)',
          }}
        >
          <div className="flex items-baseline gap-4">
            <div className="flex items-baseline gap-1">
              <span
                className="text-xl sm:text-2xl font-semibold text-[#F3EDE2] tabular-nums leading-none"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {hud.speedKmh}
              </span>
              <span className="text-[10px] font-medium text-[#F3EDE2]/65 tracking-wider">
                km/s
              </span>
            </div>
            <span className="h-4 w-px bg-[#F3EDE2]/20" aria-hidden="true" />
            <div className="flex items-baseline gap-1">
              <span
                className="text-xl sm:text-2xl font-semibold text-[#F3EDE2] tabular-nums leading-none"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {hud.altitudeM}
              </span>
              <span className="text-[10px] font-medium text-[#F3EDE2]/65 tracking-wider">
                m
              </span>
            </div>
          </div>

          {/* Stamina meter */}
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] font-medium text-[#F3EDE2]/60 tracking-wide whitespace-nowrap">
              Güç
            </span>
            <div className="h-1.5 w-24 sm:w-28 rounded-full bg-[#F3EDE2]/15 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-100"
                style={{
                  width: `${hud.stamina}%`,
                  backgroundColor: hud.boosting ? '#F2BE6B' : '#D99B43',
                }}
              />
            </div>
          </div>
        </div>

        {/* Top-Right Compact Utility Controls */}
        <div className="pointer-events-auto relative flex items-center gap-2">
          <div
            aria-label={`Build ${buildVersion}`}
            className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/70 px-2 py-1 font-mono text-[9px] sm:text-[10px] tracking-wide text-white/85 shadow backdrop-blur"
          >
            <span className="text-amber-300">BUILD</span>
            <code>{buildVersion.replace('+dirty', '*')}</code>
          </div>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Atmosfer ve kamera ayarları"
            aria-expanded={settingsOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              setSettingsOpen((v) => !v);
            }}
            className="flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold text-[#F3EDE2] cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: settingsOpen ? 'rgba(217, 155, 67, 0.88)' : 'rgba(14, 20, 28, 0.68)',
              color: settingsOpen ? '#11151B' : '#F3EDE2',
              border: `1px solid ${settingsOpen ? '#F6D395' : 'rgba(243, 237, 226, 0.22)'}`,
            }}
          >
            {settingsOpen ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
            <span className="hidden sm:inline whitespace-nowrap">Atmosfer</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#F3EDE2] cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: 'rgba(14, 20, 28, 0.68)',
              border: '1px solid rgba(243, 237, 226, 0.22)',
            }}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Duraklat"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#F3EDE2] cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: 'rgba(14, 20, 28, 0.68)',
              border: '1px solid rgba(243, 237, 226, 0.22)',
            }}
          >
            <Pause className="w-4 h-4" />
          </button>

          {/* Compact Collapsible Atmosphere & Camera Drawer */}
          {settingsOpen && (
            <div
              className="absolute right-0 top-[52px] z-30 w-[264px] rounded-xl p-3.5"
              style={{
                backgroundColor: 'rgba(14, 19, 27, 0.92)',
                border: '1px solid rgba(243, 237, 226, 0.2)',
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.52)',
              }}
            >
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#F3EDE2]/65">
                Atmosfer
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {ATMOSPHERE_LIST.map((item) => {
                  const active = atmosphere === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectAtmosphere(item.id);
                      }}
                      className="flex min-h-[42px] items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? 'rgba(217, 155, 67, 0.22)' : 'rgba(243, 237, 226, 0.05)',
                        color: active ? '#F2BE6B' : '#F3EDE2',
                        border: `1px solid ${active ? 'rgba(217, 155, 67, 0.7)' : 'rgba(243, 237, 226, 0.08)'}`,
                      }}
                    >
                      <AtmosphereIcon id={item.id} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="my-3 h-px bg-[#F3EDE2]/12" />

              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#F3EDE2]/65">
                <Camera className="w-3.5 h-3.5" />
                <span>Kamera</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CAMERA_OPTIONS.map((cam) => {
                  const active = cameraMode === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectCamera(cam.id);
                      }}
                      className="flex min-h-[40px] items-center justify-center rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                      style={{
                        backgroundColor: active ? 'rgba(127, 183, 212, 0.24)' : 'rgba(243, 237, 226, 0.05)',
                        color: active ? '#B5E0F5' : '#F3EDE2',
                        border: `1px solid ${active ? 'rgba(127, 183, 212, 0.72)' : 'rgba(243, 237, 226, 0.08)'}`,
                      }}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Ergonomic Thumb Controls */}
      <div className="pointer-events-none flex items-end justify-between gap-4">
        {/* Left Thumb: Dynamic Virtual Joystick */}
        <TouchJoystick onChange={onJoystick} />

        {/* Right Thumb: Flight Action Cluster */}
        <div className="pointer-events-auto grid grid-cols-2 gap-2.5 sm:gap-3">
          {/* Glide / Slow */}
          <button
            type="button"
            aria-label="Süzül ve yavaşla"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setGlideHeld(true);
              onGlide(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setGlideHeld(false);
              onGlide(false);
            }}
            onPointerCancel={() => {
              setGlideHeld(false);
              onGlide(false);
            }}
            className="touch-surface flex h-[58px] w-[62px] sm:h-[62px] sm:w-[68px] flex-col items-center justify-center gap-0.5 rounded-full text-[#F3EDE2] cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: glideHeld ? 'rgba(127, 183, 212, 0.42)' : 'rgba(14, 20, 28, 0.56)',
              border: `1.5px solid ${glideHeld ? '#A5D6EF' : 'rgba(243, 237, 226, 0.28)'}`,
            }}
          >
            <Feather className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-wide">Süzül</span>
          </button>

          {/* Wing Flap */}
          <button
            type="button"
            aria-label="Kanat çırp ve yüksel"
            onPointerDown={(e) => {
              e.stopPropagation();
              onFlap();
            }}
            className="touch-surface flex h-[58px] w-[62px] sm:h-[62px] sm:w-[68px] flex-col items-center justify-center gap-0.5 rounded-full text-[#F3EDE2] cursor-pointer active:scale-90 transition-transform"
            style={{
              backgroundColor: 'rgba(14, 20, 28, 0.6)',
              border: '1.5px solid rgba(243, 237, 226, 0.34)',
            }}
          >
            <ChevronsUp className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-wide">Kanat</span>
          </button>

          {/* Plasma Fire */}
          <button
            type="button"
            aria-label="Plazma ateşi püskürt"
            onPointerDown={(e) => {
              e.stopPropagation();
              onFire();
            }}
            className="touch-surface flex h-[60px] w-[62px] sm:h-[64px] sm:w-[68px] flex-col items-center justify-center gap-0.5 rounded-full cursor-pointer active:scale-90 transition-transform"
            style={{
              backgroundColor: hud.fireReady ? 'rgba(66, 128, 178, 0.65)' : 'rgba(14, 20, 28, 0.45)',
              color: hud.fireReady ? '#EEF7FF' : 'rgba(243, 237, 226, 0.45)',
              border: `1.5px solid ${hud.fireReady ? 'rgba(145, 212, 255, 0.85)' : 'rgba(243, 237, 226, 0.2)'}`,
            }}
          >
            <Flame className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-wide">Ateş</span>
          </button>

          {/* Boost / Dive Thrust (primary accent hold) */}
          <button
            type="button"
            aria-label="Hızlan"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setBoostHeld(true);
              onBoost(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setBoostHeld(false);
              onBoost(false);
            }}
            onPointerCancel={() => {
              setBoostHeld(false);
              onBoost(false);
            }}
            className="touch-surface flex h-[64px] w-[66px] sm:h-[68px] sm:w-[72px] flex-col items-center justify-center gap-0.5 rounded-full cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: boostHeld ? 'rgba(242, 190, 107, 0.92)' : 'rgba(217, 155, 67, 0.78)',
              color: '#11151B',
              border: `2px solid ${boostHeld ? '#FFF2D6' : '#F6D395'}`,
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Wind className="w-5 h-5" />
            <span className="text-[10px] font-bold tracking-wide">Hızlan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
