import { useCallback, useEffect, useRef, useState } from 'react';
import { BerkFlightEngine } from './game/engine';
import { AtmosphereId, CameraModeId, GamePhase, HudSnapshot } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { FlightHUD } from './components/FlightHUD';
import { PauseModal } from './components/PauseModal';

const STORAGE_KEY_ATMOSPHERE = 'berk_atmosphere';
const STORAGE_KEY_CAMERA = 'berk_camera';
const STORAGE_KEY_MUTED = 'berk_muted';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 88,
  altitudeM: 44,
  stamina: 100,
  fireReady: true,
  waterSkim: false,
  boosting: false,
};

function loadInitialAtmosphere(): AtmosphereId {
  try {
    const val = localStorage.getItem(STORAGE_KEY_ATMOSPHERE);
    if (val === 'golden' || val === 'day' || val === 'storm' || val === 'night') return val;
  } catch {
    // ignore storage restrictions
  }
  return 'golden';
}

function loadInitialCamera(): CameraModeId {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('map')) {
    return 'wide';
  }
  try {
    const val = localStorage.getItem(STORAGE_KEY_CAMERA);
    if (val === 'cinematic' || val === 'wide' || val === 'close') return val;
  } catch {
    // ignore storage restrictions
  }
  return 'cinematic';
}

function loadInitialMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_MUTED) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BerkFlightEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>(() => {
    if (typeof window !== 'undefined' && (window.location.search.includes('autostart=1') || window.location.search.includes('map=1'))) {
      return 'playing';
    }
    return 'title';
  });
  const [atmosphere, setAtmosphere] = useState<AtmosphereId>(loadInitialAtmosphere);
  const [cameraMode, setCameraMode] = useState<CameraModeId>(loadInitialCamera);
  const [muted, setMuted] = useState<boolean>(loadInitialMuted);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // Mount WebGL renderer once; UI updates never tear down the canvas
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new BerkFlightEngine(
      container,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onWebGLUnavailable: () => setWebglError(true),
      },
      atmosphere,
      cameraMode,
      muted
    );
    engineRef.current = engine;
    engine.setPhase(phaseRef.current);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once so HUD re-renders never recreate WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global keyboard shortcuts for Title / Pause / Mute
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        setPhase('playing');
        engineRef.current?.setPhase('playing', true);
        return;
      }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        if (phaseRef.current === 'playing') {
          setPhase('paused');
          engineRef.current?.setPhase('paused');
        } else if (phaseRef.current === 'paused') {
          setPhase('playing');
          engineRef.current?.setPhase('playing', true);
        }
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        setMuted((prev) => {
          const next = !prev;
          engineRef.current?.setMuted(next);
          try {
            localStorage.setItem(STORAGE_KEY_MUTED, next ? '1' : '0');
          } catch {
            // ignore
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.restartFlight();
    setPhase('playing');
    engineRef.current?.setPhase('playing', true);
  }, []);

  const handlePause = useCallback(() => {
    setPhase('paused');
    engineRef.current?.setPhase('paused');
  }, []);

  const handleResume = useCallback(() => {
    setPhase('playing');
    engineRef.current?.setPhase('playing', true);
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartFlight();
    setPhase('playing');
    engineRef.current?.setPhase('playing', true);
  }, []);

  const handleReturnTitle = useCallback(() => {
    setPhase('title');
    engineRef.current?.setPhase('title');
  }, []);

  const handleSelectAtmosphere = useCallback((id: AtmosphereId) => {
    setAtmosphere(id);
    engineRef.current?.setAtmosphere(id);
    try {
      localStorage.setItem(STORAGE_KEY_ATMOSPHERE, id);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectCamera = useCallback((id: CameraModeId) => {
    setCameraMode(id);
    engineRef.current?.setCameraMode(id);
    try {
      localStorage.setItem(STORAGE_KEY_CAMERA, id);
    } catch {
      // ignore
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      try {
        localStorage.setItem(STORAGE_KEY_MUTED, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Direct zero-rerender bindings into engine input hub
  const handleJoystick = useCallback((x: number, y: number) => engineRef.current?.setJoystick(x, y), []);
  const handleBoost = useCallback((held: boolean) => engineRef.current?.setBoost(held), []);
  const handleGlide = useCallback((held: boolean) => engineRef.current?.setGlide(held), []);
  const handleFlap = useCallback(() => engineRef.current?.triggerFlap(), []);
  const handleFire = useCallback(() => engineRef.current?.triggerFire(), []);
  const handleLookOffset = useCallback((x: number, y: number) => engineRef.current?.setLookOffset(x, y), []);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#101822]">
      {/* Dedicated isolated WebGL canvas host */}
      <div
        ref={canvasMountRef}
        data-testid="berk-canvas-host"
        className="touch-surface absolute inset-0 h-full w-full"
      />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101822] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-[#F3EDE2]/20 bg-[#172230] p-6">
            <h1 className="text-xl font-bold text-[#F3EDE2]" style={{ fontFamily: 'var(--font-display)' }}>
              3D Görüntü Desteklenmiyor
            </h1>
            <p className="mt-2 text-sm text-[#F3EDE2]/75">
              Tarayıcında WebGL kapalı görünüyor. Donanım hızlandırmayı etkinleştirip sayfayı yeniden yükleyebilirsin.
            </p>
          </div>
        </div>
      )}

      {phase !== 'playing' && (
        <div
          aria-label={`Build ${__BUILD_VERSION__}`}
          className="pointer-events-none fixed right-3 top-3 z-[60] flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/75 px-2.5 py-1 font-mono text-[9px] tracking-wide text-white/85 shadow-lg backdrop-blur"
        >
          <span className="text-amber-300">BUILD</span>
          <code>{__BUILD_VERSION__.replace('+dirty', '*')}</code>
        </div>
      )}

      {!webglError && phase === 'title' && <TitleScreen onStart={handleStart} />}

      {!webglError && phase === 'playing' && (
        <FlightHUD
          hud={hud}
          atmosphere={atmosphere}
          cameraMode={cameraMode}
          muted={muted}
          buildVersion={__BUILD_VERSION__}
          onSelectAtmosphere={handleSelectAtmosphere}
          onSelectCamera={handleSelectCamera}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onJoystick={handleJoystick}
          onBoost={handleBoost}
          onGlide={handleGlide}
          onFlap={handleFlap}
          onFire={handleFire}
          onLookOffset={handleLookOffset}
        />
      )}

      {!webglError && phase === 'paused' && (
        <PauseModal
          onResume={handleResume}
          onRestart={handleRestart}
          onTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
