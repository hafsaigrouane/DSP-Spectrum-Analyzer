import React, { useState } from 'react';
import { CheckCircle2, HelpCircle, RotateCcw } from 'lucide-react';
import { TPQuestion } from '../data/presets';
import { Lang, TRANSLATIONS } from '../i18n/translations';

interface LabQuizSectionProps {
  lang: Lang;
  title: string;
  subtitle: string;
  questions: TPQuestion[];
  onApplyQuestion?: (q: TPQuestion) => void;
}

export const LabQuizSection: React.FC<LabQuizSectionProps> = ({
  lang,
  title,
  subtitle,
  questions,
  onApplyQuestion,
}) => {
  const t = TRANSLATIONS[lang];
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});

  const answeredCount = questions.filter((q) => Boolean(selectedAnswers[q.id])).length;
  const correctCount = questions.filter(
    (q) => selectedAnswers[q.id] === q.correctOptionId
  ).length;

  return (
    <section className="rounded-2xl bg-white border border-[#F0D5CE] p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#311B24]">{title}</h2>
          <p className="text-xs text-[#73545B] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-lg bg-[#FFF2F5] border border-[#F2C3D1] text-xs font-mono-tabular font-semibold text-[#A62151]">
            {lang === 'fr' ? 'Score' : 'Score'} : {correctCount} / {questions.length}
            {answeredCount > 0 && answeredCount < questions.length
              ? ` (${answeredCount} ${lang === 'fr' ? 'rép.' : 'ans.'})`
              : ''}
          </span>
          {answeredCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedAnswers({})}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF7F5] hover:bg-[#FFE8E3] border border-[#E8C5BD] text-xs font-medium text-[#73545B] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.actions.reset}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {questions.map((q) => {
          const picked = selectedAnswers[q.id];
          const isCorrect = picked === q.correctOptionId;
          const hasAction = Boolean(
            onApplyQuestion && (q.applyConfig || q.resamplingAction || q.tp2Action)
          );

          return (
            <article
              key={q.id}
              className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-bold text-[#D6336C]">
                    {q.stepNumber}
                  </span>
                  {hasAction && onApplyQuestion && (
                    <button
                      type="button"
                      onClick={() => onApplyQuestion(q)}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#FFE3EC] hover:bg-[#FFD0DF] text-[#9B1C48] border border-[#F2B5CA] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {t.actions.loadStep}
                    </button>
                  )}
                </div>

                <p className="text-xs font-medium text-[#311B24] leading-relaxed">
                  {q.question[lang]}
                </p>

                <div className="flex flex-col gap-1.5">
                  {q.options.map((opt) => {
                    const isThisPicked = picked === opt.id;
                    let cls =
                      'bg-white border-[#F0D5CE] text-[#311B24] hover:bg-[#FFF0EC]';
                    if (picked) {
                      if (isThisPicked && opt.id === q.correctOptionId) {
                        cls =
                          'bg-[#D7F3E7] border-[#74C6A3] text-[#14533D] font-semibold';
                      } else if (isThisPicked && opt.id !== q.correctOptionId) {
                        cls =
                          'bg-[#FFE0D6] border-[#F09A82] text-[#8F2D14] font-medium';
                      } else if (opt.id === q.correctOptionId) {
                        cls =
                          'bg-[#EEFBF5] border-[#9AD8BE] text-[#14533D]';
                      }
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                        }
                        className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${cls}`}
                      >
                        {opt.label[lang]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {picked && (
                <div
                  className={`rounded-lg border p-2.5 text-xs leading-relaxed ${
                    isCorrect
                      ? 'bg-[#D7F3E7]/60 border-[#74C6A3] text-[#14533D]'
                      : 'bg-[#FFE3EC]/70 border-[#F2B5CA] text-[#8A1C42]'
                  }`}
                >
                  <div className="flex items-start gap-1.5">
                    {isCorrect ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <HelpCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{q.explanation[lang]}</span>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
