# DSP Spectrum Analyzer

## 🤝 À propos du projet

Ce projet a été réalisé dans le cadre de notre formation en ingénierie, dans le cadre d’un travail collaboratif entre deux étudiantes.

L’objectif était de concevoir et de développer conjointement un analyseur de spectre numérique (*DSP Spectrum Analyzer*), en mettant en commun nos connaissances, nos compétences et nos idées.

## 👩‍💻 Équipe du projet

Ce travail a été mené conjointement par :

- **Yasmine El Maimouni** — [GitHub](https://github.com/ElMaimouniYasmine-TP)
- **Hafsa Igrouane** — [GitHub](https://github.com/hafsaigrouane)

Les deux membres ont participé à la réalisation du projet, en collaborant tout au long des différentes étapes de son développement.

## 🔗 Dépôts GitHub

Le projet est également disponible sur le dépôt de notre collaboratrice :

- [Dépôt de Yasmine](https://github.com/ElMaimouniYasmine-TP/DSP-Spectrum-Analyzer)
- [Dépôt de Hafsa](https://github.com/hafsaigrouane/DSP-Spectrum-Analyzer)

## 🌐 Démonstration en ligne

- [Accéder à l’application DSP Spectrum Analyzer](https://elmaimouniyasmine-tp.github.io/DSP-Spectrum-Analyzer/)
- [Accéder à la démonstration publiée depuis le dépôt de Hafsa](https://hafsaigrouane.github.io/DSP-Spectrum-Analyzer/)
- [Consulter le compte rendu TNS (PDF)](Compte_rendu_TNS.pdf)

*Projet réalisé en collaboration dans le cadre de notre formation en ingénierie.*

---

## 1. Langage actuel & Architecture hybride Python / SciPy

### Langage actuellement utilisé
- **Frontend & Moteur DSP actuel** : **TypeScript (ES2022)**, **React 19**, **Vite**, **Tailwind CSS v4** et **HTML5 Canvas**.
- Tous les calculs numériques actuels (FFT exacte à $N$ points par Cooley-Tukey / Bluestein, fenêtrage de Hanning périodique avec correction de perte de crête, synthèse de Fourier, filtrage Butterworth bilinéaire et rééchantillonnage numérique) sont codés directement dans [`src/dsp/engine.ts`](src/dsp/engine.ts) sans boîte noire externe.

### Architecture Python + NumPy + Scipy
Si l'évaluation requiert l'usage de **Python**, l'interface SpectraLab est conservée à l'identique et communique avec le backend Python fourni dans [`python_dsp/`](python_dsp/) :

```text
┌────────────────────────────────────┐        REST JSON (/api/dsp/*)        ┌─────────────────────────────────────┐
│ Interface SpectraLab (React/Canvas)│ ◄──────────────────────────────────► │ Backend Python (FastAPI)            │
│ - Chaîne d'acquisition interactive │                                      │ - python_dsp/dsp_core.py            │
│ - Graphes temps & spectre          │                                      │ - NumPy (rfft, rfftfreq)            │
│ - TP1, Rééchantillonnage, TP2, TD  │                                      │ - SciPy (butter, sosfilt, resample) │
└────────────────────────────────────┘                                      └─────────────────────────────────────┘
```

---

## 2. Modules pédagogiques couverts

1. **TP 1 — Acquisition & Échantillonnage (`Fe = 20 kHz, N = 1000` par défaut)**
   - Chaîne d'acquisition interactive : Générateur $x(t)$ $\to$ Filtre anti-repliement $\to$ Échantillonneur $\to$ Analyseur spectral.
   - Signaux officiels :
     - $x_1(t) = \cos(2\pi \cdot 1000 t)$
     - $x_2(t) = \cos(2\pi \cdot 1000 t) + 2\cos(2\pi \cdot 2000 t)$
     - $x_3(t) = \cos(2\pi \cdot 1000 t) + 2\cos(2\pi \cdot 2000 t) + 5\cos(2\pi \cdot 8000 t)$
   - Saisie libre de formules mathématiques $x(t)$ et signaux typiques (sinus, triangle, carré, dent de scie) avec troncature explicite des harmoniques pour le critère de Shannon.
   - Distinction des 3 régimes : $F_e > 2F_{\max}$, $F_e = 2F_{\max}$ (16 kHz pour $x_3$), $F_e < 2F_{\max}$ (repliement de $8\text{ kHz} \to 4\text{ kHz}$ à $F_e = 12\text{ kHz}$ et $\to 0\text{ Hz}$ à $F_e = 8\text{ kHz}$).
   - Balayage animé fluide de $F_e$ de $20\text{ kHz}$ à $1\text{ kHz}$ et répliques spectrales aux multiples $kF_e$.

2. **Rééchantillonnage numérique ($F_{e,\text{init}} \to F_{e,\text{final}}$)**
   - Distinction pédagogique **Échantillonnage (Analogique $\to$ Numérique)** vs **Rééchantillonnage (Numérique $\to$ Numérique)**.
   - Décimation ($F_{e,\text{final}} < F_{e,\text{init}}$) et suréchantillonnage ($F_{e,\text{final}} > F_{e,\text{init}}$).
   - Comparaison temporelle et spectrale **avec et sans filtrage anti-repliement / anti-images**.

3. **TP 2 — FFT, Synthèse de Fourier & Filtrage Passe-Bas**
   - **FFT (`Fe = 1000 Hz, N = 10 000` par défaut, $\Delta f = F_e/N = 0.1\text{ Hz}$)** : calcul exact à $N$ points, normalisation DC/Nyquist, correction d'amplitude liée au fenêtrage et tableau comparatif amplitudes théoriques vs mesurées.
   - **Synthèse de Fourier** : jusqu'à 50 rangs harmoniques (bornés par Nyquist $F_e/2$), distinction rang maximal $K_{\max}$ vs nombre de composantes non nulles, erreur RMS et explication du phénomène de Gibbs.
   - **Filtrage Passe-Bas Butterworth (ordres 1, 2, 4)** : 4 graphes entrée/sortie temps & fréquence, réponse numérique exacte $|H(f)|$ et interprétation pédagogique automatique.

4. **Validation pédagogique (TP1, TP2 & TD)**
   - Reproduction directe des expériences de référence du compte rendu.
   - Espace **TD** préparé sans énoncés inventés, prêt à accueillir les exercices officiels.

---

## 3. Structure du dépôt

```text
├── src/
│   ├── dsp/
│   │   ├── engine.ts            # Moteur DSP pur TypeScript (FFT, Rééchantillonnage, Synthèse, LPF)
│   │   └── mathParser.ts        # Analyseur syntaxique sécurisé des formules x(t)
│   ├── components/
│   │   ├── SignalChainNetwork.tsx
│   │   ├── SignalChart.tsx
│   │   ├── TP1LabView.tsx
│   │   ├── ResamplingLabView.tsx
│   │   ├── TP2LabView.tsx
│   │   ├── ValidationLabView.tsx
│   │   └── ArchitectureLabView.tsx
│   ├── data/presets.ts          # Expériences de référence TP1/TP2 & structure TD
│   └── i18n/translations.ts     # Traductions FR / EN
├── python_dsp/                  # Architecture backend Python / NumPy / SciPy
│   ├── dsp_core.py
│   ├── api_server.py
│   ├── test_dsp.py
│   └── requirements.txt
├── tests/
│   └── dsp.test.ts              # Suite de tests numériques TypeScript
└── README.md
```

---

## 4. Installation, Tests numériques & Exécution

### Frontend Web (TypeScript / React)
```bash
npm install
npm run dev           # Lance l'application sur http://localhost:3000
npx tsx tests/dsp.test.ts   # Exécute la suite de tests numériques DSP
npm run lint          # Vérification TypeScript
npm run build         # Build production + version hors ligne SpectraLab_Offline.html
```

### Backend Python (NumPy / SciPy) — Optionnel
```bash
pip install -r python_dsp/requirements.txt
python -m unittest python_dsp/test_dsp.py
uvicorn python_dsp.api_server:app --reload --port 8000
```
