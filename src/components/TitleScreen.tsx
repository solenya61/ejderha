interface TitleScreenProps {
  onStart: () => void;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 md:p-14">
      {/* Upper scrim for clean typographic contrast without blocking center vista */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-72"
        style={{
          background:
            'linear-gradient(180deg, rgba(10, 15, 22, 0.72) 0%, rgba(10, 15, 22, 0.28) 55%, rgba(10, 15, 22, 0) 100%)',
        }}
      />

      {/* Top-Left / Center-Mobile Title Lockup */}
      <div className="relative z-10 flex flex-col items-start max-w-lg pt-2 sm:pt-4">
        {/* Bespoke Nordic Dragon Crest SVG Emblem */}
        <svg
          viewBox="0 0 280 54"
          className="h-11 sm:h-12 w-auto mb-3"
          aria-hidden="true"
        >
          <path
            d="M140 8 L154 20 L140 44 L126 20 Z"
            fill="rgba(217, 155, 67, 0.18)"
            stroke="#D99B43"
            strokeWidth="1.6"
          />
          <path
            d="M140 16 L146 22 L140 34 L134 22 Z"
            fill="#F2BE6B"
          />
          {/* Left swept dragon wing silhouette */}
          <path
            d="M122 26 C96 14, 58 10, 12 20 C36 22, 56 26, 72 34 C82 26, 98 25, 118 32 Z"
            fill="#F3EDE2"
            fillOpacity="0.92"
          />
          {/* Right swept dragon wing silhouette */}
          <path
            d="M158 26 C184 14, 222 10, 268 20 C244 22, 224 26, 208 34 C198 26, 182 25, 162 32 Z"
            fill="#F3EDE2"
            fillOpacity="0.92"
          />
          <line x1="20" y1="42" x2="112" y2="42" stroke="rgba(243,237,226,0.35)" strokeWidth="1" />
          <line x1="168" y1="42" x2="260" y2="42" stroke="rgba(243,237,226,0.35)" strokeWidth="1" />
        </svg>

        <h1
          className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-[0.06em] text-[#F3EDE2] hud-text-shadow leading-[1.08]"
          style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
        >
          Berk Gökyüzü
        </h1>

        <p className="mt-2.5 text-sm sm:text-base text-[#F3EDE2]/80 tracking-wide hud-text-shadow max-w-sm">
          Ejderhanla Berk falezleri, Viking köyü ve kuzey denizi üzerinde özgürce süzül.
        </p>

        <button
          type="button"
          data-start="true"
          onClick={(e) => {
            e.currentTarget.blur();
            onStart();
          }}
          className="pointer-events-auto mt-6 inline-flex items-center justify-center gap-3 min-h-[52px] px-8 rounded-lg text-sm sm:text-base font-semibold tracking-wider text-[#11151B] bg-[#D99B43] hover:bg-[#E7AD56] active:scale-[0.98] transition-transform cursor-pointer border border-[#F6D395]/60"
          style={{ boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)' }}
        >
          <span>Uçuşa Başla</span>
          <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M5 10h10M11 6l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* Bottom flat borderless control hint */}
      <div className="relative z-10 flex items-center justify-center sm:justify-start pb-1">
        <p className="text-xs sm:text-sm text-[#F3EDE2]/75 tracking-wide hud-text-shadow text-center sm:text-left">
          Sol Joystick: Yön ve Dalış · Sağ Düğmeler: Hız, Kanat, Süzülme ve Ateş
        </p>
      </div>
    </div>
  );
}
