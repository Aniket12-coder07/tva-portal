import React, { useState } from 'react';
import { ABOUT_TVA } from '../../content/about';

export const AboutAndLakshyaPage: React.FC = () => {
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const activeStage = ABOUT_TVA.lakshya.stages[activeStageIdx];

  return (
    <div className="space-y-8">
      <div>
        <p className="tva-label text-tva-accent">{ABOUT_TVA.brand.tagline}</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          {ABOUT_TVA.brand.name}
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Journey in Numbers */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ABOUT_TVA.journeyInNumbers.stats.map((stat) => (
          <div key={stat.raw} className="tva-glass rounded-2xl p-4">
            <p className="font-display text-xl font-bold text-tva-accent">{stat.value}</p>
            <p className="mt-1 text-xs text-tva-muted">{stat.label}</p>
          </div>
        ))}
      </section>

      {/* About, Purpose, Vision */}
      <section className="grid gap-4 lg:grid-cols-3">
        <article className="tva-glass rounded-2xl p-5">
          <h2 className="tva-label text-tva-accent">{ABOUT_TVA.aboutUs.heading}</h2>
          <p className="mt-2 text-xs leading-relaxed text-tva-text">{ABOUT_TVA.aboutUs.body}</p>
        </article>
        <article className="tva-glass rounded-2xl p-5">
          <h2 className="tva-label text-tva-accent">{ABOUT_TVA.ourPurpose.heading}</h2>
          <p className="mt-2 text-xs leading-relaxed text-tva-text">{ABOUT_TVA.ourPurpose.body}</p>
        </article>
        <article className="tva-glass rounded-2xl p-5">
          <h2 className="tva-label text-tva-accent">{ABOUT_TVA.vision.heading}</h2>
          <p className="mt-2 text-xs leading-relaxed text-tva-text">{ABOUT_TVA.vision.body}</p>
        </article>
      </section>

      {/* LAKSHYA: Left Vertical Tab List + Detail Panel */}
      <section className="tva-glass rounded-3xl p-5 sm:p-6">
        <p className="tva-label text-tva-accent">{ABOUT_TVA.lakshya.heading}</p>
        <p className="mt-1.5 text-sm text-tva-muted">{ABOUT_TVA.lakshya.intro}</p>

        <div className="mt-5 grid gap-4 lg:grid-cols-[260px_1fr]">
          <div
            role="tablist"
            aria-label="Lakshya programme stages"
            className="flex flex-col gap-1.5"
          >
            {ABOUT_TVA.lakshya.stages.map((stage, idx) => {
              const selected = idx === activeStageIdx;
              return (
                <button
                  key={stage.number}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveStageIdx(idx)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-tva-accent font-semibold text-tva-accent-contrast'
                      : 'border border-tva-border bg-tva-panel/60 text-tva-text hover:border-tva-accent'
                  }`}
                >
                  <span className="font-mono text-[11px] opacity-80">{stage.number}</span>
                  <span>{stage.title}</span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="flex flex-col justify-center rounded-2xl border border-tva-border bg-tva-panel p-6"
          >
            <span className="tva-label text-tva-accent">Stage {activeStage.number}</span>
            <h3 className="mt-1 font-display text-2xl font-bold text-tva-text">
              {activeStage.title}
            </h3>
            <div className="my-3 h-0.5 w-12 bg-tva-accent" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-tva-muted">{activeStage.description}</p>
          </div>
        </div>
      </section>

      {/* Mission, Why TVA, Core Values */}
      <div className="grid gap-4 lg:grid-cols-2">
        <article className="tva-glass rounded-2xl p-5">
          <h2 className="tva-label text-tva-accent">{ABOUT_TVA.mission.heading}</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs text-tva-text">
            {ABOUT_TVA.mission.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>

        <article className="tva-glass rounded-2xl p-5">
          <h2 className="tva-label text-tva-accent">{ABOUT_TVA.whyTva.heading}</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs text-tva-text">
            {ABOUT_TVA.whyTva.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <h3 className="tva-label mt-5 text-tva-accent">{ABOUT_TVA.coreValues.heading}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ABOUT_TVA.coreValues.items.map((val) => (
              <span
                key={val}
                className="rounded-full border border-tva-border bg-tva-panel px-2.5 py-0.5 text-[11px] text-tva-text"
              >
                {val}
              </span>
            ))}
          </div>
        </article>
      </div>

      {/* Our Message */}
      <section className="tva-glass rounded-2xl p-6 text-center">
        <h2 className="tva-label text-tva-accent">{ABOUT_TVA.ourMessage.heading}</h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-relaxed text-tva-muted">
          {ABOUT_TVA.ourMessage.body}
        </p>
        <p className="mt-3 font-display text-lg font-bold text-tva-text">
          {ABOUT_TVA.ourMessage.motto}
        </p>
        <p className="tva-label mt-2 text-tva-accent">{ABOUT_TVA.ourMessage.closing}</p>
      </section>
    </div>
  );
};
