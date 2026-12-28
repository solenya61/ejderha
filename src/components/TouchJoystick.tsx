import { useRef, useState } from 'react';

interface TouchJoystickProps {
  onChange: (x: number, y: number) => void;
}

const MAX_RADIUS = 44;

export function TouchJoystick({ onChange }: TouchJoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ cx: number; cy: number }>({ cx: 0, cy: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const updateFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - centerRef.current.cx;
    const dy = clientY - centerRef.current.cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;

    setKnob({ x: kx, y: ky, active: true });
    // Invert Y so pushing thumb UP climbs (+steerY) and pulling DOWN dives (-steerY)
    onChange(kx / MAX_RADIUS, -ky / MAX_RADIUS);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    e.stopPropagation();
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerIdRef.current = e.pointerId;
    centerRef.current = {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Uçuş yön joystick kontrolü"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      className="touch-surface pointer-events-auto relative flex h-[126px] w-[126px] sm:h-[136px] sm:w-[136px] items-center justify-center rounded-full"
      style={{
        backgroundColor: knob.active ? 'rgba(16, 22, 30, 0.56)' : 'rgba(16, 22, 30, 0.36)',
        border: `1.5px solid ${knob.active ? 'rgba(217, 155, 67, 0.72)' : 'rgba(243, 237, 226, 0.28)'}`,
        boxShadow: 'inset 0 0 24px rgba(0,0,0,0.35)',
      }}
    >
      {/* Compass ticks */}
      <span className="pointer-events-none absolute top-2.5 h-2 w-[2px] bg-[#F3EDE2]/45 rounded-full" />
      <span className="pointer-events-none absolute bottom-2.5 h-2 w-[2px] bg-[#F3EDE2]/45 rounded-full" />
      <span className="pointer-events-none absolute left-2.5 w-2 h-[2px] bg-[#F3EDE2]/45 rounded-full" />
      <span className="pointer-events-none absolute right-2.5 w-2 h-[2px] bg-[#F3EDE2]/45 rounded-full" />

      {/* Subtle directional chevron cues */}
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-5 w-3.5 h-3.5 text-[#F3EDE2]/40" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M6 15l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute bottom-5 w-3.5 h-3.5 text-[#F3EDE2]/40" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      {/* Movable thumb puck */}
      <div
        className="pointer-events-none flex h-[54px] w-[54px] items-center justify-center rounded-full"
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          transition: knob.active ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
          backgroundColor: knob.active ? 'rgba(217, 155, 67, 0.88)' : 'rgba(243, 237, 226, 0.24)',
          border: `2px solid ${knob.active ? '#F6D395' : 'rgba(243, 237, 226, 0.62)'}`,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45)',
        }}
      >
        <div
          className="h-3 w-3 rounded-full"
          style={{
            backgroundColor: knob.active ? '#161B22' : 'rgba(243, 237, 226, 0.78)',
          }}
        />
      </div>
    </div>
  );
}
