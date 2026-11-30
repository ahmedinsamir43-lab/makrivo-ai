import type { NutritionPlan, Profile } from './types';
import { leanMassKg } from './plan.ts';

/**
 * Evidenzbasierte Hinweise zum Ziel. Jeder Tipp nennt seine Quelle; Zahlen werden aus Profil und Plan berechnet.
 * Keine medizinische Beratung – allgemeine Empfehlungen für gesunde Erwachsene.
 */
export interface Source { label: string; url: string }
export interface Tip { id: string; title: string; body: string; source: Source; priority: number }

export const SOURCES = {
  morton2018: { label: 'Morton et al. 2018, British Journal of Sports Medicine (Metaanalyse, 49 Studien)', url: 'https://doi.org/10.1136/bjsports-2017-097608' },
  helms2014: { label: 'Helms et al. 2014, Journal of the International Society of Sports Nutrition', url: 'https://doi.org/10.1186/1550-2783-11-20' },
  jaeger2017: { label: 'Jäger et al. 2017, ISSN Position Stand: Protein and Exercise', url: 'https://doi.org/10.1186/s12970-017-0177-8' },
  schoenfeld2018: { label: 'Schoenfeld & Aragon 2018, JISSN: Proteinverteilung über den Tag', url: 'https://doi.org/10.1186/s12970-018-0215-1' },
  schoenfeld2017: { label: 'Schoenfeld et al. 2017, Journal of Sports Sciences (Dosis-Wirkung Trainingsvolumen)', url: 'https://doi.org/10.1080/02640414.2016.1210197' },
  schoenfeld2016: { label: 'Schoenfeld et al. 2016, Sports Medicine (Trainingsfrequenz)', url: 'https://doi.org/10.1007/s40279-016-0543-8' },
  barakat2020: { label: 'Barakat et al. 2020, Strength & Conditioning Journal (Body Recomposition)', url: 'https://doi.org/10.1519/SSC.0000000000000584' },
  garthe2011: { label: 'Garthe et al. 2011, Int. Journal of Sport Nutrition and Exercise Metabolism', url: 'https://doi.org/10.1123/ijsnem.21.2.97' },
  nedeltcheva2010: { label: 'Nedeltcheva et al. 2010, Annals of Internal Medicine (Schlaf im Defizit)', url: 'https://doi.org/10.7326/0003-4819-153-7-201010050-00006' },
  dge: { label: 'Deutsche Gesellschaft für Ernährung (DGE): Referenzwert Ballaststoffe, mind. 30 g/Tag', url: 'https://www.dge.de/wissenschaft/referenzwerte/ballaststoffe/' },
  iraki2019: { label: 'Iraki et al. 2019, Sports: Ernährung in der Aufbauphase', url: 'https://doi.org/10.3390/sports7070154' },
} as const satisfies Record<string, Source>;

export type RecompOutlook = 'good' | 'moderate' | 'hard';

/**
 * Wie realistisch gleichzeitiger Fettabbau und Muskelaufbau ist (Barakat et al. 2020):
 * am besten bei Einsteigern/Wiedereinsteigern und höherem Körperfett, deutlich schwerer bei schlanken Fortgeschrittenen.
 */
export function recompOutlook(p: Profile): RecompOutlook {
  const lean = p.bodyFatPct != null && p.bodyFatPct < (p.biologicalSex === 'male' ? 15 : 23);
  const higherFat = p.bodyFatPct != null && p.bodyFatPct >= (p.biologicalSex === 'male' ? 20 : 30);
  const exp = p.trainingExperience ?? 'beginner';
  if (exp === 'advanced' && lean) return 'hard';
  if (exp === 'none' || exp === 'beginner' || higherFat) return 'good';
  return exp === 'advanced' ? 'hard' : 'moderate';
}

export function coachingTips(p: Profile, plan: NutritionPlan): Tip[] {
  const focus = p.focus ?? 'standard';
  const tips: Tip[] = [];
  const kg = p.currentWeightKg;
  const lean = leanMassKg(p);
  const days = p.strengthDaysPerWeek ?? null;
  const perKg = Math.round(plan.proteinG / kg * 10) / 10;

  // Eiweiß – Kern jeder Körperzusammensetzungs-Strategie.
  tips.push({
    id: 'protein-target', priority: 1, title: `Eiweiß: ${plan.proteinG} g pro Tag`,
    body: focus === 'recomp'
      ? `Das sind ${perKg.toLocaleString('de-DE')} g je kg Körpergewicht${lean !== null ? ` bzw. ${Math.round(plan.proteinG / lean * 10) / 10} g je kg Magermasse` : ''}. Im Kaloriendefizit schützt ein hoher Eiweißanteil die Muskulatur; für Trainierte im Defizit werden 2,3–3,1 g je kg Magermasse empfohlen.`
      : `Das sind ${perKg.toLocaleString('de-DE')} g je kg Körpergewicht. Für Muskelaufbau mit Krafttraining liegt der Nutzen im Mittel bis ca. 1,6 g/kg, die obere Spanne bei 2,2 g/kg.`,
    source: focus === 'recomp' ? SOURCES.helms2014 : SOURCES.morton2018,
  });
  const meals = 4;
  tips.push({
    id: 'protein-distribution', priority: 3, title: `Auf ${meals} Mahlzeiten verteilen`,
    body: `Etwa ${Math.round(plan.proteinG / meals)} g Eiweiß pro Mahlzeit (rund 0,4 g/kg) über mindestens vier Mahlzeiten unterstützen den Muskelaufbau besser als eine große Portion.`,
    source: SOURCES.schoenfeld2018,
  });

  if (focus === 'recomp' || focus === 'muscle') {
    tips.push({
      id: 'training', priority: days !== null && days < 2 ? 0 : 2,
      title: days !== null && days < 2 ? 'Ohne Krafttraining kein Muskelaufbau' : 'Krafttraining: Volumen und Frequenz',
      body: `${days !== null && days < 2 ? `Du trainierst aktuell ${days === 0 ? 'nicht' : 'einmal pro Woche'}. Der Trainingsreiz ist die Voraussetzung, damit im Defizit Muskeln erhalten oder aufgebaut werden. ` : ''}Bewährt sind jede Muskelgruppe mindestens zweimal pro Woche und rund 10 oder mehr harte Sätze pro Muskelgruppe und Woche, mit schrittweiser Steigerung von Gewicht oder Wiederholungen.`,
      source: days !== null && days < 2 ? SOURCES.schoenfeld2016 : SOURCES.schoenfeld2017,
    });
  }

  if (focus === 'recomp') {
    const outlook = recompOutlook(p);
    tips.push({
      id: 'recomp-outlook', priority: 1,
      title: outlook === 'good' ? 'Gute Voraussetzungen für Rekomposition' : outlook === 'moderate' ? 'Rekomposition klappt – aber langsam' : 'Rekomposition ist für dich schwer',
      body: outlook === 'good'
        ? 'Gleichzeitig Fett abbauen und Muskeln aufbauen gelingt am ehesten Einsteigern, Wiedereinsteigern und bei höherem Körperfettanteil. Ein moderates Defizit mit viel Eiweiß und Krafttraining reicht.'
        : outlook === 'moderate'
          ? 'Mit etwas Trainingserfahrung ist Rekomposition möglich, die Fortschritte sind aber kleiner. Plane in Monaten, nicht in Wochen, und miss nicht nur das Gewicht.'
          : 'Bei viel Trainingserfahrung und niedrigem Körperfett ist gleichzeitiger Auf- und Abbau kaum messbar. Effektiver sind oft getrennte Phasen: erst Defizit, dann Aufbau.',
      source: SOURCES.barakat2020,
    });
    tips.push({
      id: 'rate', priority: 2, title: 'Langsam abnehmen schützt Muskeln',
      body: `Dein Plan zielt auf ${p.pace === 'gentle' ? 'ca. 0,25' : p.pace === 'aggressive' ? 'ca. 0,75' : 'ca. 0,5'} % Körpergewicht pro Woche. In Studien verloren Athleten bei ~0,7 %/Woche weniger Kraft und Magermasse als bei ~1,4 %/Woche.`,
      source: SOURCES.garthe2011,
    });
    tips.push({
      id: 'measure', priority: 2, title: 'Die Waage allein täuscht',
      body: 'Bei Rekomposition kann das Gewicht stagnieren, während Fett sinkt und Muskeln wachsen. Vergleiche Wochendurchschnitte statt Einzelwerte und verfolge zusätzlich Bauchumfang und Kraftwerte im Training.',
      source: SOURCES.barakat2020,
    });
  }

  if (focus === 'muscle') {
    tips.push({
      id: 'surplus', priority: 2, title: 'Kleiner Überschuss genügt',
      body: 'Für Muskelaufbau reicht eine Zunahme von etwa 0,25–0,5 % Körpergewicht pro Woche. Ein größerer Überschuss erhöht vor allem den Fettanteil.',
      source: SOURCES.iraki2019,
    });
  }

  if (p.goal === 'lose') {
    tips.push({
      id: 'sleep', priority: 3, title: 'Schlaf entscheidet mit',
      body: 'In einer kontrollierten Studie führten 5,5 statt 8,5 Stunden Schlaf bei gleichem Defizit dazu, dass deutlich weniger Fett und mehr fettfreie Masse verloren ging. Plane 7–9 Stunden ein.',
      source: SOURCES.nedeltcheva2010,
    });
  }

  tips.push({
    id: 'fiber', priority: 4, title: 'Ballaststoffe für Sättigung',
    body: 'Mindestens 30 g Ballaststoffe pro Tag (Gemüse, Hülsenfrüchte, Vollkorn, Obst) erleichtern ein Defizit, weil sie bei wenig Energie lange satt machen.',
    source: SOURCES.dge,
  });

  return tips.sort((a, b) => a.priority - b.priority);
}
