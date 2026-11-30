import React, { useState, useMemo } from 'react';
import { CalculationResult, UserProfile } from '../../types/retirement';
import { REPERES_2026 } from '../../constants/parameters2026';
import {
  Lightbulb,
  TrendingUp,
  Coins,
  CalendarClock,
  Briefcase,
  PiggyBank,
  ShieldCheck,
  Info,
  ArrowRight,
} from 'lucide-react';

interface Step6AdviceProps {
  result: CalculationResult;
  profile: UserProfile;
  onGoToStep: (step: 1 | 2 | 3 | 4 | 5 | 6) => void;
}

function agircCoeffForQuarters(missingQuarters: number): number {
  if (missingQuarters <= 0) return 1;
  const capped = Math.min(20, missingQuarters);
  const first12 = Math.min(12, capped);
  const next8 = Math.max(0, capped - 12);
  return Number((1 - first12 * 0.01 - next8 * 0.0125).toFixed(4));
}

export const Step6Advice: React.FC<Step6AdviceProps> = ({
  result,
  profile,
  onGoToStep,
}) => {
  const missingQuarters = Math.max(0, result.requiredQuarters - result.totalValidatedQuarters);
  const defaultBuyback = Math.min(12, result.decoteQuarters || missingQuarters || 4);

  const [buybackQuarters, setBuybackQuarters] = useState<number>(defaultBuyback);
  const [buybackOption, setBuybackOption] = useState<'taux_seul' | 'taux_et_duree'>('taux_et_duree');
  const [extraAgircPoints, setExtraAgircPoints] = useState<number>(400);
  const [extraSurcoteQuarters, setExtraSurcoteQuarters] = useState<number>(4);

  const formatEuros = (amount: number) =>
    amount.toLocaleString('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  // 1. Simulation Rachat de Trimestres (Art. L. 351-14-1 CSS)
  const buybackSimulation = useMemo(() => {
    const isEligible = result.eligibilityStatus !== 'ineligible';
    const currentBase = result.basePensionMonthlyGross;
    const currentAgirc = result.agircMonthlyGross;
    const currentTotal = result.totalMonthlyGross;

    if (!isEligible || result.sam <= 0) {
      return {
        canSimulate: false,
        newBase: currentBase,
        newAgirc: currentAgirc,
        newTotal: currentTotal,
        monthlyGain: 0,
        annualGain: 0,
        newRate: result.liquidationRate,
        newProratisation: result.proratisation,
        newAgircCoeff: result.agircAbattementCoeff,
        estimatedCostMin: buybackQuarters * 3200,
        estimatedCostMax: buybackQuarters * 6200,
      };
    }

    // Nouveau nombre de trimestres de décote après rachat
    const newDecoteQuarters = Math.max(0, result.decoteQuarters - buybackQuarters);
    const newRate = Math.max(0.375, 0.50 - newDecoteQuarters * 0.00625);

    // Proratisation améliorée uniquement si option "taux_et_duree"
    const newValidated =
      buybackOption === 'taux_et_duree'
        ? result.totalValidatedQuarters + buybackQuarters
        : result.totalValidatedQuarters;
    const newProratisation = Math.min(1, newValidated / result.prorationQuarters);

    const childFactor = profile.childrenCount >= 3 ? 1.10 : 1.0;
    const rawNewBase =
      (result.sam * newRate * newProratisation * (1 + result.surcoteRate) / 12) * childFactor;
    const newBase = Number(Math.max(currentBase, rawNewBase).toFixed(2));

    // Impact Agirc-Arrco si le rachat réduit la décote
    const newMissingDuration = Math.max(0, result.requiredQuarters - newValidated);
    const missingAge = Math.max(
      0,
      Math.ceil((REPERES_2026.ageTauxPleinAutomatiqueAnnees * 12 - result.ageAtDeparture.totalMonths) / 3)
    );
    const effectiveMissing =
      newDecoteQuarters === 0 ? 0 : Math.min(newMissingDuration, missingAge);
    const newAgircCoeff =
      result.agircAbattementCoeff < 1
        ? agircCoeffForQuarters(effectiveMissing)
        : result.agircAbattementCoeff;

    const agircRatio =
      result.agircAbattementCoeff > 0 ? newAgircCoeff / result.agircAbattementCoeff : 1;
    const newAgirc = Number((currentAgirc * agircRatio).toFixed(2));
    const newTotal = Number((newBase + newAgirc).toFixed(2));
    const monthlyGain = Number(Math.max(0, newTotal - currentTotal).toFixed(2));
    const annualGain = Number((monthlyGain * 12).toFixed(2));

    // Coût indicatif par trimestre selon l'option (barème VPLR indicatif)
    const unitMin = buybackOption === 'taux_et_duree' ? 4200 : 2900;
    const unitMax = buybackOption === 'taux_et_duree' ? 6600 : 4500;

    return {
      canSimulate: true,
      newBase,
      newAgirc,
      newTotal,
      monthlyGain,
      annualGain,
      newRate,
      newProratisation,
      newAgircCoeff,
      estimatedCostMin: buybackQuarters * unitMin,
      estimatedCostMax: buybackQuarters * unitMax,
    };
  }, [result, profile.childrenCount, buybackQuarters, buybackOption]);

  // 2. Simulation Points Agirc-Arrco supplémentaires
  const agircPointsSimulation = useMemo(() => {
    const coeff = result.eligibilityStatus === 'ineligible' ? 1 : result.agircAbattementCoeff;
    const childFactor = profile.childrenCount >= 3 && !result.agircChildBonusCapped ? 1.10 : 1.0;
    const annualGain = extraAgircPoints * result.agircPointValue * coeff * childFactor;
    const monthlyGain = Number((annualGain / 12).toFixed(2));
    return {
      monthlyGain,
      annualGain: Number(annualGain.toFixed(2)),
    };
  }, [extraAgircPoints, result, profile.childrenCount]);

  // 3. Simulation Décalage de départ (Surcote +1,25% / trimestre)
  const surcoteSimulation = useMemo(() => {
    const baseBeforeSurcote =
      result.surcoteRate > 0
        ? result.basePensionMonthlyGross / (1 + result.surcoteRate)
        : result.basePensionMonthlyGross;
    const addedRate = extraSurcoteQuarters * 0.0125;
    const monthlyBaseGain = Number((baseBeforeSurcote * addedRate).toFixed(2));
    return {
      addedPercent: (addedRate * 100).toFixed(2).replace('.', ','),
      monthlyBaseGain,
      annualBaseGain: Number((monthlyBaseGain * 12).toFixed(2)),
    };
  }, [extraSurcoteQuarters, result]);

  const replacementGap = Math.max(0, 75 - result.grossReplacementRate);

  return (
    <div className="max-w-4xl mx-auto space-y-7 animate-fadeIn">
      {/* En-tête de l'étape 6 */}
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-200 mb-1">
          <Lightbulb className="w-3.5 h-3.5" />
          Étape 6 sur 6 — Conseils &amp; Optimisation
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Améliorer votre future retraite
        </h2>
        <p className="text-sm text-slate-500 max-w-2xl mx-auto">
          Simulez l’impact du rachat de trimestres, de l’acquisition de points Agirc-Arrco, du décalage de départ
          et du cumul emploi-retraite sur votre pension actuelle.
        </p>
      </div>

      {/* Bandeau synthèse du profil courant */}
      <div className="bg-gradient-to-r from-institution-900 via-institution-800 to-tealbrand-800 text-white rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-tealbrand-300">
            Situation de référence (Étape 5)
          </span>
          <div className="text-2xl sm:text-3xl font-black">
            {result.eligibilityStatus === 'ineligible'
              ? 'Départ non éligible à la date choisie'
              : `${formatEuros(result.totalMonthlyGross)} / mois brut`}
          </div>
          <p className="text-xs text-slate-200">
            {result.totalValidatedQuarters} / {result.requiredQuarters} trimestres •{' '}
            {result.decoteQuarters > 0
              ? `Décote active (${result.decoteQuarters} trim.)`
              : result.surcoteQuarters > 0
              ? `Surcote active (+${result.surcoteQuarters} trim.)`
              : 'Taux plein (50 %)'}
            {result.agircAbattementCoeff < 1 &&
              ` • Coeff. Agirc-Arrco ${result.agircAbattementCoeff.toFixed(2).replace('.', ',')}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onGoToStep(5)}
          className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors shrink-0"
        >
          <span>Revenir au Bilan</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 1. SIMULATEUR RACHAT DE TRIMESTRES (VPLR) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                1. Rachat de trimestres (Versement pour la retraite — VPLR)
              </h3>
              <p className="text-xs text-slate-500">
                Art. L. 351-14-1 CSS : rachetez jusqu’à 12 trimestres (années d’études supérieures ou années incomplètes)
                pour réduire la décote et/ou augmenter votre durée d’assurance.
              </p>
            </div>
          </div>
          {result.decoteQuarters > 0 ? (
            <span className="self-start px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
              Recommandé ({result.decoteQuarters} trim. de décote)
            </span>
          ) : missingQuarters > 0 ? (
            <span className="self-start px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
              {missingQuarters} trim. manquants en durée
            </span>
          ) : (
            <span className="self-start px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
              Durée complète atteinte
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Contrôles */}
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                <label htmlFor="buyback-quarters">Nombre de trimestres à racheter</label>
                <span className="text-indigo-700 font-mono">{buybackQuarters} trimestre(s)</span>
              </div>
              <input
                id="buyback-quarters"
                type="range"
                min={0}
                max={12}
                value={buybackQuarters}
                onChange={(e) => setBuybackQuarters(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                <span>0</span>
                <span>4</span>
                <span>8</span>
                <span>12 (max légal)</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 block">Option de rachat CNAV</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBuybackOption('taux_seul')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all text-left ${
                    buybackOption === 'taux_seul'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold">Taux seul</div>
                  <div className="text-[10px] opacity-80">Réduit uniquement la décote</div>
                </button>
                <button
                  type="button"
                  onClick={() => setBuybackOption('taux_et_duree')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all text-left ${
                    buybackOption === 'taux_et_duree'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold">Taux + Durée</div>
                  <div className="text-[10px] opacity-80">Améliore taux et proratisation</div>
                </button>
              </div>
            </div>
          </div>

          {/* Résultat simulé */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
            {buybackSimulation.canSimulate ? (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-slate-600">Gain mensuel brut estimé :</span>
                  <span className="text-xl font-black text-emerald-700">
                    +{formatEuros(buybackSimulation.monthlyGain)} / mois
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs text-slate-600">
                  <span>Gain annuel brut :</span>
                  <strong className="text-slate-900">+{formatEuros(buybackSimulation.annualGain)} / an</strong>
                </div>
                <div className="flex items-baseline justify-between text-xs text-slate-600">
                  <span>Nouvelle pension totale estimée :</span>
                  <strong className="text-institution-800">{formatEuros(buybackSimulation.newTotal)} / mois</strong>
                </div>
                <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
                  <div>
                    Taux : {(buybackSimulation.newRate * 100).toFixed(2).replace('.', ',')} % • Proratisation :{' '}
                    {(buybackSimulation.newProratisation * 100).toFixed(1).replace('.', ',')} %
                  </div>
                  <div>
                    Coût indicatif avant déduction fiscale :{' '}
                    <strong>
                      {buybackSimulation.estimatedCostMin.toLocaleString('fr-FR')} € à{' '}
                      {buybackSimulation.estimatedCostMax.toLocaleString('fr-FR')} €
                    </strong>{' '}
                    (déductible du revenu imposable).
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-600">
                Définissez une date de départ éligible et un SAM pour chiffrer l’impact exact du rachat de trimestres.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 2. SIMULATEUR POINTS AGIRC-ARRCO */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
          <div className="p-2.5 rounded-xl bg-tealbrand-50 text-tealbrand-700 shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              2. Acquisition / Rachat de points Agirc-Arrco
            </h3>
            <p className="text-xs text-slate-500">
              Chaque point Agirc-Arrco acquis vaut <strong>{result.agircPointValue.toFixed(4).replace('.', ',')} €/an</strong>{' '}
              (valeur 2025). {result.agircAbattementCoeff < 1 && 'Atteindre le taux plein supprime également la minoration définitive.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div>
            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
              <label htmlFor="extra-agirc-points">Points Agirc-Arrco supplémentaires</label>
              <span className="text-tealbrand-700 font-mono">+{extraAgircPoints} points</span>
            </div>
            <input
              id="extra-agirc-points"
              type="range"
              min={0}
              max={2000}
              step={50}
              value={extraAgircPoints}
              onChange={(e) => setExtraAgircPoints(Number(e.target.value))}
              className="w-full accent-tealbrand-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
              <span>0 pt</span>
              <span>500 pts</span>
              <span>1 000 pts</span>
              <span>2 000 pts</span>
            </div>
          </div>

          <div className="bg-tealbrand-50/50 rounded-xl border border-tealbrand-200 p-4 space-y-1.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-tealbrand-900">Gain complémentaire estimé :</span>
              <span className="text-lg font-black text-tealbrand-800">
                +{formatEuros(agircPointsSimulation.monthlyGain)} / mois
              </span>
            </div>
            <div className="text-xs text-tealbrand-800 flex justify-between">
              <span>Soit par an (brut) :</span>
              <strong>+{formatEuros(agircPointsSimulation.annualGain)} / an</strong>
            </div>
          </div>
        </div>
      </section>

      {/* 3. CARTES STRATÉGIQUES : SURCOTE, CER, ÉPARGNE PER & DISPOSITIFS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Décalage de départ & Surcote */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                3. Décaler votre départ (Surcote +1,25 % / trim.)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Art. L. 351-1-2 CSS : chaque trimestre civil cotisé au-delà de l’âge légal et du taux plein majore
                définitivement votre pension de base de +1,25 %.
              </p>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
              <label htmlFor="extra-surcote">Trimestres supplémentaires travaillés à taux plein</label>
              <span className="text-emerald-700">+{extraSurcoteQuarters} trim. (+{surcoteSimulation.addedPercent} %)</span>
            </div>
            <input
              id="extra-surcote"
              type="range"
              min={1}
              max={12}
              value={extraSurcoteQuarters}
              onChange={(e) => setExtraSurcoteQuarters(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 flex justify-between items-center">
            <span>Bonus estimé sur la retraite de base :</span>
            <strong className="text-sm">+{formatEuros(surcoteSimulation.monthlyBaseGain)} / mois</strong>
          </div>
        </div>

        {/* Cumul Emploi-Retraite & PER */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-50 text-amber-700 shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                4. Optimiser le Cumul Emploi-Retraite (CER)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {profile.cerEnabled ? (
                  result.cerAnalysis.status === 'INTEGRAL'
                    ? 'Vous bénéficiez du CER intégral : vos revenus d’activité ne sont pas plafonnés et génèrent de nouveaux droits à la retraite (plafonnés à 5 % du PASS).'
                    : 'Votre CER est actuellement plafonné. Attendez l’âge légal à taux plein (et liquidez toutes vos pensions) pour passer au CER intégral, ou privilégiez un nouvel employeur pour éviter la carence de 6 mois.'
                ) : (
                  'Si vous envisagez une reprise d’activité à taux plein après l’âge légal, le CER intégral permet de cumuler 100 % de vos pensions et de nouveaux droits.'
                )}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-start gap-3">
            <div className="p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0">
              <PiggyBank className="w-5 h-5" />
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <div className="font-bold text-slate-900">Épargne retraite (PER) &amp; MICO</div>
              {result.micoApplied ? (
                <p>
                  Votre pension bénéficie du <strong>Minimum Contributif (+{formatEuros(result.micoComplementMonthly)}/mois)</strong>.
                  Veillez à liquider toutes vos pensions obligatoires pour conserver ce complément sous le plafond de 1 394,86 €/mois.
                </p>
              ) : replacementGap > 5 ? (
                <p>
                  Votre taux de remplacement brut est de <strong>{result.grossReplacementRate} %</strong>. Un versement sur un{' '}
                  <strong>Plan d’Épargne Retraite (PER)</strong> permet de compenser l’écart tout en réduisant votre impôt sur le revenu.
                </p>
              ) : (
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Bon taux de remplacement ({result.grossReplacementRate} %). Un PER reste pertinent pour optimiser la fiscalité en fin de carrière.
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Note méthodologique */}
      <div className="flex items-start gap-2.5 p-4 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p>
          Les simulations de rachat de trimestres et de surcote présentées ci-dessus sont fournies à titre indicatif selon les barèmes en vigueur en 2025.
          Avant toute démarche, demandez un chiffrage officiel personnalisé auprès de votre caisse (Assurance Retraite / Agirc-Arrco).
        </p>
      </div>
    </div>
  );
};
