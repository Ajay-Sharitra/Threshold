import React, { useEffect, useState } from 'react';
import { StoryCutsceneDefinition } from '../engine/storyCampaign';

interface StoryCutsceneProps {
  sequence: StoryCutsceneDefinition;
  onComplete: () => void;
}

export const StoryCutscene: React.FC<StoryCutsceneProps> = ({ sequence, onComplete }) => {
  const [beatIndex, setBeatIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const beat = sequence.beats[beatIndex];
  const lastBeat = beatIndex === sequence.beats.length - 1;
  const visibleCharacters = Math.min(
    beat.dialogue.length,
    Math.floor((progress / 0.42) * beat.dialogue.length),
  );

  useEffect(() => {
    setBeatIndex(0);
  }, [sequence.id]);

  useEffect(() => {
    setProgress(0);
    const duration = beat.durationMs;
    const start = performance.now();
    const interval = window.setInterval(() => {
      setProgress(Math.min(1, (performance.now() - start) / duration));
    }, 40);
    const timeout = window.setTimeout(() => {
      if (lastBeat) onComplete();
      else setBeatIndex((current) => current + 1);
    }, duration);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [beat.id, beat.durationMs, lastBeat, onComplete]);

  const advance = () => {
    if (lastBeat) onComplete();
    else setBeatIndex((current) => current + 1);
  };

  return (
    <section
      className="story-cutscene fixed inset-0 z-[80] flex items-center justify-center overflow-hidden bg-[#030405] text-[#e5e2d9]"
      aria-label={`Story cutscene: ${sequence.title}`}
      role="dialog"
      aria-modal="true"
    >
      <div className="story-cutscene__world absolute inset-0" />
      <div className={`story-cutscene__atmosphere story-shot--${beat.visual} absolute inset-0`} />
      <div className="story-cutscene__scanlines absolute inset-0 pointer-events-none" />

      <div className="story-cutscene__letterbox story-cutscene__letterbox--top absolute inset-x-0 top-0" />
      <div className="story-cutscene__letterbox story-cutscene__letterbox--bottom absolute inset-x-0 bottom-0" />

      <div className="relative z-10 flex h-full w-full max-w-6xl flex-col justify-between px-7 py-9 md:px-14 md:py-12">
        <header className="flex items-start justify-between gap-5">
          <div className="space-y-2">
            <div className="font-mono-tech text-[10px] tracking-[0.24em] text-[#d6b87a]">
              THRESHOLD INCIDENT ARCHIVE · {sequence.label}
            </div>
            <h1 className="font-display text-2xl tracking-[0.14em] text-[#f0ede5] md:text-4xl">
              {sequence.title}
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-[#a4a8ae] md:text-sm">
              {sequence.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="shrink-0 border border-[#66635b]/70 bg-black/35 px-3 py-2 font-mono-tech text-[10px] tracking-[0.14em] text-[#c4c0b5] transition-colors hover:border-[#d6b87a] hover:text-[#f0dcae]"
          >
            SKIP
          </button>
        </header>

        <div className="grid grid-cols-1 gap-8 pb-3 md:grid-cols-[1fr_auto] md:items-end">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[10px] tracking-[0.18em] text-[#d6b87a]">
              <span>{beat.shot}</span>
              <span className="text-[#77746d]">/</span>
              <span className="text-[#92949a]">{beat.location}</span>
            </div>
            <div className="border-l-2 border-[#d6b87a]/75 bg-black/45 py-4 pl-5 pr-5 backdrop-blur-[2px]">
              <div className="mb-2 font-mono-tech text-[10px] tracking-[0.22em] text-[#d6b87a]">
                {beat.speaker}
              </div>
              <p className="min-h-[5.5rem] text-sm leading-[1.9] text-[#f0ede5] md:text-base">
                {beat.dialogue.slice(0, visibleCharacters)}
                {visibleCharacters < beat.dialogue.length && (
                  <span className="story-cutscene__cursor ml-0.5">▋</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              {sequence.beats.map((item, index) => (
                <span
                  key={item.id}
                  className={`h-[2px] flex-1 transition-colors duration-300 ${
                    index <= beatIndex ? 'bg-[#d6b87a]' : 'bg-[#f0ede5]/20'
                  }`}
                />
              ))}
            </div>
            <div className="font-mono-tech text-[9px] tracking-[0.16em] text-[#777b83]">
              RECORD {String(beatIndex + 1).padStart(2, '0')} / {String(sequence.beats.length).padStart(2, '0')}
            </div>
          </div>

          <button
            type="button"
            onClick={advance}
            className="justify-self-start border border-[#d6b87a]/70 bg-[#d6b87a] px-5 py-3 font-mono-tech text-[10px] font-bold tracking-[0.16em] text-[#090a0c] transition-colors hover:bg-[#efcf91] md:justify-self-end"
          >
            {lastBeat ? 'ENTER SECTOR' : 'NEXT SHOT'}
          </button>
        </div>
      </div>
    </section>
  );
};
