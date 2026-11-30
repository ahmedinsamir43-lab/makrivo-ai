import type { Food } from './types';

/** Simple literal matching only: NEVER treat this as medical/allergen safety verification. */
export function directExclusionMatches(food: Food, exclusionNote: string | null): string[] {
  if (!exclusionNote?.trim()) return [];
  const haystack = `${food.name} ${food.ingredientsText ?? ''} ${food.allergensTags ?? ''}`.toLocaleLowerCase('de');
  const fragments = exclusionNote.split(/[,;\n]/).map(s => s.trim().toLocaleLowerCase('de'));
  return [...new Set(fragments.filter(s => s.length >= 3 && s.length <= 45 && haystack.includes(s)))];
}

export function formatAllergens(food: Food): string | null {
  return food.allergensTags?.split(',').map(tag => tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')).filter(Boolean).join(', ') || null;
}
