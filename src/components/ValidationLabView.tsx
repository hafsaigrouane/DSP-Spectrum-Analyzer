import React from 'react';
import { BookOpen, PlayCircle } from 'lucide-react';
import {
  TP1_REFERENCE_EXPERIMENTS,
  TP1ReferenceExperiment,
  TP2_REFERENCE_EXPERIMENTS,
  TP2ReferenceExperiment,
} from '../data/presets';
import { Lang, TRANSLATIONS } from '../i18n/translations';

interface ValidationLabViewProps {
  lang: Lang;
  onRunTp1Experiment: (exp: TP1ReferenceExperiment) => void;
  onRunTp2Experiment: (exp: TP2ReferenceExperiment) => void;
}

export const ValidationLabView: React.FC<ValidationLabViewProps> = ({
  lang,
  onRunTp1Experiment,
  onRunTp2Experiment,
}) => {
  const t = TRANSLATIONS[lang];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-[#311B24]">
          {t.validation.headerTitle}
        </h1>
        <p className="text-xs sm:text-sm text-[#73545B] mt-0.5">{t.validation.headerSub}</p>
      </div>

      {/* TP1 Reference Experiments */}
      <section className="rounded-2xl bg-white border border-[#F0D5CE] p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#1F7A5C]" />
          <h2 className="text-base font-semibold text-[#311B24]">{t.validation.tp1Title}</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {TP1_REFERENCE_EXPERIMENTS.map((exp) => (
            <article
              key={exp.id}
              className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-semibold text-[#1F7A5C]">
                    {exp.code}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-[#73545B]">
                    {exp.paramsDisplay}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#311B24]">{exp.title[lang]}</h3>
                <div className="rounded-md bg-white border border-[#F0D5CE] px-2.5 py-1.5 text-xs font-mono-tabular text-[#311B24]">
                  {exp.formulaDisplay}
                </div>
                <p className="text-xs text-[#73545B] leading-relaxed">
                  {exp.expectedObservation[lang]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRunTp1Experiment(exp)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#E6F7EF] hover:bg-[#D2F0E2] text-[#14533D] border border-[#82CEA9] transition-colors cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>{t.actions.reproduceExp}</span>
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* TP2 Reference Experiments */}
      <section className="rounded-2xl bg-white border border-[#F0D5CE] p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#D6336C]" />
          <h2 className="text-base font-semibold text-[#311B24]">{t.validation.tp2Title}</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {TP2_REFERENCE_EXPERIMENTS.map((exp) => (
            <article
              key={exp.id}
              className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-semibold text-[#D6336C]">
                    {exp.code}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-[#73545B]">
                    {exp.paramsDisplay}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#311B24]">{exp.title[lang]}</h3>
                <p className="text-xs text-[#73545B] leading-relaxed">
                  {exp.expectedObservation[lang]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRunTp2Experiment(exp)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#FFE3EC] hover:bg-[#FFD0DF] text-[#9B1C48] border border-[#F2B5CA] transition-colors cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>{t.actions.reproduceExp}</span>
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
