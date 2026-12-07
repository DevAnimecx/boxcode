import React, { useEffect, useState } from 'react';
import { Delete, ShieldCheck } from 'lucide-react';

interface PinPadProps {
  mode: 'setup' | 'unlock';
  disabled?: boolean;
  error?: string | null;
  shakeKey?: number;
  onComplete: (pin: string) => void | Promise<void>;
}

export function PinPad({
  mode,
  disabled = false,
  error = null,
  shakeKey = 0,
  onComplete,
}: PinPadProps) {
  const [pinLength, setPinLength] = useState<4 | 6>(4);
  const [value, setValue] = useState('');
  const [confirmFirst, setConfirmFirst] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = error || localError;
  const maxLen = mode === 'setup' ? pinLength : 6;

  useEffect(() => {
    setValue('');
  }, [shakeKey]);

  const handleDigit = (digit: string) => {
    if (disabled) return;
    setLocalError(null);
    if (value.length >= maxLen) return;
    const next = value + digit;
    setValue(next);

    if (mode === 'setup' && next.length === pinLength) {
      if (!confirmFirst) {
        setTimeout(() => {
          setConfirmFirst(next);
          setValue('');
        }, 160);
      } else if (confirmFirst === next) {
        onComplete(next);
      } else {
        setLocalError('Passcodes do not match — try again');
        setConfirmFirst(null);
        setTimeout(() => setValue(''), 220);
      }
    }
  };

  const handleBackspace = () => {
    if (disabled) return;
    setLocalError(null);
    setValue((v) => v.slice(0, -1));
  };

  const handleSubmitUnlock = () => {
    if (disabled || value.length < 4) return;
    onComplete(value);
  };

  // Physical keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter' && mode === 'unlock' && value.length >= 4) {
        e.preventDefault();
        handleSubmitUnlock();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const dotsCount = mode === 'setup' ? pinLength : Math.max(4, Math.min(6, value.length || 4));

  return (
    <div className="space-y-4 select-none">
      {mode === 'setup' && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-amber-300 font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {confirmFirst ? 'Confirm your passcode' : 'Create your passcode'}
          </span>
          {!confirmFirst && (
            <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden text-[11px]">
              {([4, 6] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    setPinLength(len);
                    setValue('');
                    setLocalError(null);
                  }}
                  className={`px-2 py-0.5 font-mono ${
                    pinLength === len ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  {len}-digit
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Glowing PIN Boxes */}
      <div
        key={shakeKey}
        className={`flex items-center justify-center gap-2.5 ${displayError ? 'animate-bc-shake' : ''}`}
      >
        {Array.from({ length: dotsCount }).map((_, idx) => {
          const filled = idx < value.length;
          return (
            <div
              key={idx}
              className={`w-11 h-12 rounded-xl border flex items-center justify-center transition-all duration-150 ${
                filled
                  ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_16px_rgba(245,158,11,0.28)] scale-105'
                  : 'border-slate-700/90 bg-[#0D0D14]'
              }`}
            >
              <span
                className={`w-2.5 h-2.5 rounded-full transition-all ${
                  filled ? 'bg-amber-300 scale-100' : 'bg-slate-700 scale-75'
                }`}
              />
            </div>
          );
        })}
      </div>

      {displayError && (
        <p className="text-xs text-rose-400 text-center font-medium">{displayError}</p>
      )}

      {/* Tactile Keypad */}
      <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => handleDigit(d)}
            className="h-12 rounded-xl bg-[#0D0D14] border border-slate-800 hover:border-amber-500/45 hover:bg-amber-500/10 active:scale-95 transition-all text-base font-mono font-semibold text-slate-100 disabled:opacity-40"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled}
          onClick={handleBackspace}
          className="h-12 rounded-xl bg-[#0D0D14] border border-slate-800 hover:bg-slate-800 active:scale-95 transition-all flex items-center justify-center text-slate-400 disabled:opacity-40"
          aria-label="Backspace"
        >
          <Delete className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handleDigit('0')}
          className="h-12 rounded-xl bg-[#0D0D14] border border-slate-800 hover:border-amber-500/45 hover:bg-amber-500/10 active:scale-95 transition-all text-base font-mono font-semibold text-slate-100 disabled:opacity-40"
        >
          0
        </button>

        {mode === 'unlock' ? (
          <button
            type="button"
            disabled={disabled || value.length < 4}
            onClick={handleSubmitUnlock}
            className="h-12 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 transition-all text-slate-950 font-bold text-xs disabled:opacity-40"
          >
            Unlock
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setConfirmFirst(null);
              setValue('');
              setLocalError(null);
            }}
            className="h-12 rounded-xl bg-[#0D0D14] border border-slate-800 text-[11px] text-slate-400 hover:text-slate-200"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
