import React, { useState } from 'react';
import { FileDown, MonitorDown, WifiOff, X } from 'lucide-react';
import { Lang } from '../i18n/translations';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const isLocalFileMode =
  typeof window !== 'undefined' && window.location.protocol === 'file:';

export const OfflineDownloadButton: React.FC<{ lang: Lang }> = ({ lang }) => {
  if (isLocalFileMode) {
    return null;
  }

  const label =
    lang === 'fr' ? 'App Hors Ligne (.html)' : 'Offline App (.html)';

  return (
    <a
      href="/SpectraLab_Offline.html"
      download="SpectraLab_Offline.html"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FFE3EC] hover:bg-[#FFD0DF] text-[#9B1C48] border border-[#F2B5CA] transition-colors whitespace-nowrap shrink-0"
    >
      <FileDown className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </a>
  );
};

export const PWAInstallButton: React.FC<{ lang: Lang }> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isLocalFileMode) {
    return null;
  }

  const label = lang === 'fr' ? 'Installer sur le PC' : 'Install Desktop App';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FFF2CC] hover:bg-[#FFE6A3] text-[#8A4B08] border border-[#F2CE74] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <MonitorDown className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#311B24]/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#F0D5CE] p-5 shadow-lg flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#311B24]">
                {lang === 'fr'
                  ? 'Utiliser SpectraLab 100 % hors ligne sur PC'
                  : 'Use SpectraLab 100% Offline on Desktop'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="p-1 rounded-md text-[#73545B] hover:text-[#311B24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FFF7F5] border border-[#F0D5CE] p-3 flex flex-col gap-2">
              <p className="text-xs font-medium text-[#311B24]">
                {lang === 'fr'
                  ? 'Méthode recommandée (100 % hors ligne + partage facile) :'
                  : 'Recommended method (100% offline + easy sharing):'}
              </p>
              <p className="text-xs text-[#73545B] leading-relaxed">
                {lang === 'fr'
                  ? 'Téléchargez le fichier autonome SpectraLab_Offline.html sur votre Bureau. Double-cliquez dessus : il s’ouvre directement dans Edge ou Chrome sans connexion Internet ni serveur, et vous pouvez l’envoyer par e-mail ou WhatsApp à votre binôme.'
                  : 'Download the standalone SpectraLab_Offline.html file to your Desktop. Double-click it to open directly in Edge or Chrome with no internet or server needed, and share the file directly with your teammates.'}
              </p>
              <a
                href="/SpectraLab_Offline.html"
                download="SpectraLab_Offline.html"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D6336C] hover:bg-[#B82558] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'fr'
                    ? 'Télécharger SpectraLab_Offline.html'
                    : 'Download SpectraLab_Offline.html'}
                </span>
              </a>
            </div>

            {isIOS ? (
              <p className="text-xs text-[#73545B] leading-relaxed">
                {lang === 'fr'
                  ? 'Sur iOS Safari : touchez Partager puis « Sur l’écran d’accueil ».'
                  : 'On iOS Safari: tap Share and select "Add to Home Screen".'}
              </p>
            ) : (
              <ol className="text-xs text-[#73545B] leading-relaxed list-decimal pl-4 flex flex-col gap-1.5">
                <li>
                  {lang === 'fr'
                    ? 'Raccourci navigateur (Chrome) : menu ⋮ → « Caster, enregistrer et partager » → « Installer la page en tant qu’application… ».'
                    : 'Browser shortcut (Chrome): menu ⋮ → "Cast, save, and share" → "Install page as app…".'}
                </li>
                <li>
                  {lang === 'fr'
                    ? 'Raccourci navigateur (Edge) : menu ··· → « Plus d’outils » → « Applications » → « Installer ce site en tant qu’application ».'
                    : 'Browser shortcut (Edge): menu ··· → "More tools" → "Apps" → "Install this site as an app".'}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-1 w-full rounded-lg border border-[#F0D5CE] bg-[#FFF7F5] hover:bg-[#FFEAE5] py-2 text-xs font-semibold text-[#311B24] cursor-pointer"
            >
              {lang === 'fr' ? 'Fermer' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang: Lang }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-[#311B24] text-[#FFF7F5] px-3 py-2 text-xs font-medium shadow-md">
      <WifiOff className="w-3.5 h-3.5 text-[#FFB3C6]" />
      <span>
        {lang === 'fr'
          ? 'Mode hors ligne — Exécution 100 % locale'
          : 'Offline Mode — Running 100% locally'}
      </span>
    </div>
  );
};
