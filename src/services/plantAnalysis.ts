/**
 * Checking a plant against a fresh photo.
 *
 * v4 has no diagnosis endpoint — nothing that reads yellowing leaves and
 * names a cause — so this asks the question the contract *can* answer:
 * **is this still the plant we think it is?** A misidentified plant gets
 * the wrong care indefinitely, and a photo of the real thing is the one
 * moment that mistake is catchable.
 *
 * Everything else on the results screen is drawn from the profile we
 * already hold: the problems to look for, and the watering qualifiers
 * worth checking against what the photo shows.
 */

import { environment } from '../config';
import { identifyPlant, photoUriToPayload } from '../api';
import type { CandidateSummary, IdentifyOutcome, LocalConditions } from '../api';
import type { Area, Plant } from '../models';
import { effectiveCadence, describeCadence } from './plantCare';

export interface PlantAnalysis {
  /** The contract's outcome — `uncertain` and friends are 200s. */
  outcome: IdentifyOutcome;
  /** What would help, when nothing was identified. */
  guidance: string | null;
  /** Best match, or `null` when the outcome was empty. */
  candidate: CandidateSummary | null;
  /**
   * `true` when the model agrees with what we have stored, `false` when
   * it names something else, `null` when there is nothing to compare —
   * no candidate, or a plant with no identity of its own yet.
   */
  identityAgrees: boolean | null;
  /** What the photo plus the stored profile are worth saying. */
  observations: string[];
  /** Things to check or do, from the profile we already hold. */
  suggestions: string[];
}

/** The line that tells the model what it is looking at. */
function describeSubject(plant: Plant): string {
  const botanical = plant.identity?.botanicalName ?? plant.species;
  const common = plant.identity?.commonName ?? plant.name;
  const named = botanical ? `${common} (${botanical})` : common;
  return (
    `This is my ${named}. Confirm what it is from the photo, and say if ` +
    'it looks like something else.'
  );
}

function normalise(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Whether the model's answer matches what the plant already claims to
 * be. Compared on botanical name — a common name can resolve to a
 * different plant, which is the whole reason the contract prefers the
 * binomial.
 */
function comparesTo(plant: Plant, candidate: CandidateSummary | null): boolean | null {
  if (!candidate) return null;
  const stored = normalise(plant.identity?.botanicalName ?? plant.species);
  if (!stored) return null;
  return normalise(candidate.identity.botanicalName) === stored;
}

/** What the profile says is worth watching for, in this season. */
function suggestionsFromProfile(plant: Plant): string[] {
  const out: string[] = [];
  const profile = plant.care?.profile;

  const cadence = effectiveCadence(plant);
  if (cadence) {
    out.push(`Its schedule is ${describeCadence(cadence).toLowerCase()} — still right?`);
  } else {
    out.push('No watering schedule yet — worth setting one.');
  }

  if (profile?.watering.checkBeforeWatering) {
    out.push(profile.watering.checkBeforeWatering);
  }
  if (profile?.watering.winterFactor === 0) {
    out.push('Remember it wants no water at all once dormant.');
  }
  for (const problem of profile?.commonProblems ?? []) {
    out.push(`Check for ${problem.toLowerCase()}.`);
  }

  return out;
}

export interface AnalyzeArgs {
  plant: Plant;
  photoUri: string | null;
  area?: Area | null;
  conditions?: LocalConditions | null;
}

/**
 * Run the check. Costs one AI check; the caller says so before calling.
 */
export async function analyzePlant({
  plant,
  photoUri,
  area,
  conditions,
}: AnalyzeArgs): Promise<PlantAnalysis> {
  if (!environment.features.aiAnalysis) {
    return dummyAnalysis(plant);
  }

  const photo = photoUri ? await photoUriToPayload(photoUri) : null;

  const response = await identifyPlant({
    ...(photo
      ? { photoBase64: photo.photoBase64, mediaType: photo.mediaType }
      : {}),
    textNote: describeSubject(plant),
    areaName: area?.name,
    areaDescription: area?.description || undefined,
    conditions: conditions ?? undefined,
  });

  const candidate = response.candidates[0] ?? null;
  const identityAgrees = comparesTo(plant, candidate);

  const observations: string[] = [];
  if (candidate) {
    observations.push(candidate.headline);
    if (candidate.disambiguation) observations.push(candidate.disambiguation);
  }

  return {
    outcome: response.outcome,
    guidance: response.guidance,
    candidate,
    identityAgrees,
    observations,
    suggestions: suggestionsFromProfile(plant),
  };
}

// ── Dummy (Alpha1) ─────────────────────────────────────────────────

function dummyAnalysis(plant: Plant): PlantAnalysis {
  const name = plant.identity?.commonName ?? plant.name ?? 'This plant';
  return {
    outcome: 'identified',
    guidance: null,
    candidate: null,
    identityAgrees: true,
    observations: [
      `Leaf colour looks healthy — ${name} shows consistent green pigmentation.`,
      'Growth pattern looks normal for its type.',
    ],
    suggestions: suggestionsFromProfile(plant),
  };
}
