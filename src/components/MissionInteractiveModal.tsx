import React, { useState } from 'react';
import { KeyRound, Scale, X } from 'lucide-react';
import { MissionNode } from '../engine/types';

interface MissionInteractiveModalProps {
  puzzleNode: MissionNode | null;
  moralNode: MissionNode | null;
  onSubmitPuzzle: (nodeId: string, code: string) => { ok: boolean; message: string };
  onSelectMoralChoice: (nodeId: string, choiceId: string) => void;
  onDismiss: () => void;
}

export const MissionInteractiveModal: React.FC<MissionInteractiveModalProps> = ({
  puzzleNode,
  moralNode,
  onSubmitPuzzle,
  onSelectMoralChoice,
  onDismiss,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!puzzleNode && !moralNode) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!puzzleNode) return;
    const res = onSubmitPuzzle(puzzleNode.id, codeInput);
    if (!res.ok) {
      setFeedback(res.message);
    } else {
      setCodeInput('');
      setFeedback(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 font-mono text-zinc-100">
      {puzzleNode && (
        <div className="w-full max-w-md border border-amber-500/60 bg-zinc-950 p-5 shadow-2xl">
          <div className="flex items-start justify-between border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Security Terminal Decoder
                </div>
                <div className="text-sm font-bold text-white">{puzzleNode.title}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="border border-zinc-700 p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-zinc-300">{puzzleNode.description}</p>
          {puzzleNode.puzzleHint && (
            <div className="mt-3 border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs text-cyan-300">
              RECOVERED INTEL: {puzzleNode.puzzleHint}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <input
              type="text"
              maxLength={6}
              autoFocus
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value.replace(/[^0-9]/g, ''));
                setFeedback(null);
              }}
              placeholder="ENTER 4-DIGIT CIPHER"
              className="w-full border border-zinc-700 bg-black px-3 py-2.5 text-center text-lg tracking-[0.35em] text-amber-300 outline-none focus:border-amber-400"
            />
            {feedback && <div className="text-xs text-red-400">{feedback}</div>}
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 border border-amber-500 bg-amber-500/20 py-2 text-xs font-semibold uppercase tracking-wider text-amber-200 hover:bg-amber-500/30 cursor-pointer"
              >
                Authenticate Cipher
              </button>
              {puzzleNode.puzzleCode && (
                <button
                  type="button"
                  onClick={() => setCodeInput(puzzleNode.puzzleCode ?? '')}
                  className="border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  Auto-Fill Intel
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {moralNode && moralNode.moralChoices && (
        <div className="w-full max-w-lg border border-purple-500/60 bg-zinc-950 p-5 shadow-2xl">
          <div className="flex items-start justify-between border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2.5">
              <Scale className="h-4 w-4 text-purple-400" />
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                  Irreversible Expedition Decision
                </div>
                <div className="text-sm font-bold text-white">{moralNode.title}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="border border-zinc-700 p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-zinc-300">{moralNode.description}</p>

          <div className="mt-4 space-y-2.5">
            {moralNode.moralChoices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => onSelectMoralChoice(moralNode.id, choice.id)}
                className="w-full border border-zinc-700 bg-zinc-900/80 p-3.5 text-left transition hover:border-purple-400 hover:bg-purple-950/40 cursor-pointer"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-white">
                  {choice.label}
                </div>
                <div className="mt-1 text-xs text-zinc-300">{choice.summary}</div>
                <div className="mt-1.5 text-[11px] text-purple-300">
                  Consequence Tag: {choice.consequenceTag} · Extraction: {choice.altersExtraction}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
