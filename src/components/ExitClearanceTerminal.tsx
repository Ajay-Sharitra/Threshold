import React, { useEffect, useRef, useState } from 'react';
import { Terminal, X } from 'lucide-react';

interface ExitClearanceTerminalProps {
  existingName: string | null;
  onSubmitName: (name: string) => void;
  onClose: () => void;
}

/**
 * Diegetic 1996 Backrooms Exit Clearance Terminal (opened ONLY via the 3D corridor terminal):
 * Invites the player to log their name to unlock "Emergency Exit #01", then briefly glitches
 * crimson ("ERROR: NO EXIT REGISTERED — IDENTITY ARCHIVED") before dropping them back in silence.
 */
export const ExitClearanceTerminal: React.FC<ExitClearanceTerminalProps> = ({
  existingName,
  onSubmitName,
  onClose,
}) => {
  const [draft, setDraft] = useState(existingName ?? '');
  const [archivedName, setArchivedName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!archivedName) return;
    const tid = window.setTimeout(() => {
      onClose();
    }, 1250);
    return () => window.clearTimeout(tid);
  }, [archivedName, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed.length < 2) return;
    onSubmitName(trimmed);
    setArchivedName(trimmed.toUpperCase());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sector 0 Exit Clearance Terminal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
    >
      <div
        className={`w-full max-w-md rounded-lg border p-5 font-vhs shadow-2xl transition-colors duration-150 ${
          archivedName
            ? 'border-red-500/70 bg-[#140506] text-red-300'
            : 'border-emerald-400/45 bg-[#06120c] text-emerald-200'
        }`}
      >
        <div className="flex items-center justify-between border-b border-current/20 pb-2.5">
          <div className="flex items-center gap-2 text-xs tracking-wider">
            <Terminal className="h-4 w-4" />
            <span>
              {archivedName
                ? 'SECTOR 0 // CLEARANCE FAULT'
                : 'SECTOR 0 // EXIT CLEARANCE LOG'}
            </span>
          </div>
          {!archivedName && (
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-emerald-400/30 px-2 py-0.5 text-[11px] text-emerald-200/80 hover:bg-emerald-400/15 cursor-pointer"
              aria-label="Close terminal"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {archivedName ? (
          <div className="py-5 space-y-2 text-xs">
            <p className="text-red-400 font-semibold tracking-wider">
              ERROR 0x00 // EMERGENCY EXIT #01 DOES NOT EXIST
            </p>
            <p className="text-red-200/85">
              OPERATOR RECORD &ldquo;{archivedName}&rdquo; ARCHIVED PERMANENTLY.
            </p>
            <p className="text-red-400/75 text-[11px]">
              RETURNING TO SECTOR 0... DO NOT STOP WALKING.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="space-y-1 text-xs text-emerald-100/80 leading-relaxed">
              <p>FACILITY BUILDING MAINTENANCE · OCT 14 1996</p>
              <p>
                Enter your first name to verify personnel clearance and unlock Emergency Exit Door
                #01.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="exit-clearance-name"
                className="block text-[11px] tracking-wider text-emerald-300/90"
              >
                OPERATOR NAME:
              </label>
              <input
                ref={inputRef}
                id="exit-clearance-name"
                type="text"
                maxLength={20}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type your name..."
                autoComplete="off"
                className="w-full rounded border border-emerald-400/45 bg-black/60 px-3 py-2 text-sm text-emerald-100 placeholder:text-emerald-400/35 focus:border-emerald-300 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-emerald-400/25 px-3 py-1.5 text-xs text-emerald-200/75 hover:bg-emerald-400/10 cursor-pointer"
              >
                Step Back
              </button>
              <button
                type="submit"
                disabled={draft.trim().length < 2}
                className="rounded border border-emerald-400/60 bg-emerald-500/25 px-4 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-40 cursor-pointer"
              >
                Request Exit Clearance
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
