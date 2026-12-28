interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(8, 12, 18, 0.62)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-xs rounded-xl p-6 text-center"
        style={{
          backgroundColor: 'rgba(16, 22, 30, 0.96)',
          border: '1px solid rgba(243, 237, 226, 0.22)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
        }}
      >
        <h2
          id="pause-title"
          className="text-2xl font-bold tracking-[0.06em] text-[#F3EDE2]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Duraklatıldı
        </h2>
        <p className="mt-1.5 text-xs text-[#F3EDE2]/65">
          Berk Adası gökyüzü seni bekliyor.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="min-h-[48px] w-full rounded-lg bg-[#D99B43] hover:bg-[#E7AD56] text-[#11151B] font-semibold text-sm tracking-wide cursor-pointer active:scale-[0.98] transition-transform"
          >
            Devam Et
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="min-h-[46px] w-full rounded-lg text-[#F3EDE2] font-medium text-sm cursor-pointer active:scale-[0.98] transition-transform"
            style={{
              backgroundColor: 'rgba(243, 237, 226, 0.08)',
              border: '1px solid rgba(243, 237, 226, 0.16)',
            }}
          >
            Yeniden Başlat
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="min-h-[44px] w-full rounded-lg text-[#F3EDE2]/75 hover:text-[#F3EDE2] font-medium text-sm cursor-pointer transition-colors"
          >
            Ana Ekran
          </button>
        </div>
      </div>
    </div>
  );
}
