/**
 * Types for the Plantera AI contract, v4 (`docs/AI_API.md`).
 *
 * Transcribed from the contract rather than inferred, so the names here
 * are the names on the wire. Decoding ignores unknown keys — the API
 * adds fields additively — so a newer server cannot break an older
 * client.
 *
 * The one thing to hold on to: **list and detail are different shapes.**
 * `identify` and `suggest` return `CandidateSummary` — what a card draws
 * and what a filter needs. Everything schedulable (watering cadence,
 * pruning, flowering, container sizing) lives on `PlantProfile`, fetched
 * for the single plant the user picked. See §1 of the contract.
 */

// ── Vocabulary ─────────────────────────────────────────────────────

/** Hemisphere-neutral, so nothing shifts for southern users. */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * Five values, not six: `silty` is deliberately absent — people can't
 * reliably tell silt from loam, and it behaves like loam. Shared with
 * `AreaItem.soilType`, so candidates can be matched against saved areas.
 */
export type SoilTexture = 'sandy' | 'loam' | 'clay' | 'chalky' | 'peaty';

export type Drainage = 'free_draining' | 'average' | 'slow' | 'waterlogged';

export type SoilPhBand = 'acidic' | 'neutral' | 'alkaline';

/** Growth *form* — independent of `Lifecycle`. */
export type PlantType =
  | 'tree'
  | 'conifer'
  | 'shrub'
  | 'climber'
  | 'perennial'
  | 'bulb'
  | 'grass'
  | 'fern'
  | 'succulent'
  | 'cactus'
  | 'herb'
  | 'vegetable'
  | 'fruit'
  | 'aquatic';

/**
 * Lifespan — independent of `PlantType` (a vegetable may be annual like
 * lettuce or perennial like asparagus). Load-bearing: `hardiness` is
 * `null` for anything that isn't a perennial, because an annual dying at
 * frost is by design, not a warning.
 */
export type Lifecycle = 'annual' | 'biennial' | 'perennial';

export type FoliageRetention = 'evergreen' | 'semi_evergreen' | 'deciduous';

/** Speed only — separate from `SpreadHabit`, which is about vigour. */
export type GrowthRate = 'slow' | 'moderate' | 'fast';

/** `runner` (mint, bamboo) needs a physical barrier. */
export type SpreadHabit = 'clumping' | 'spreading' | 'runner';

export type Difficulty = 'Easy' | 'Moderate' | 'Hard';

export type WateringNeed = 'low' | 'moderate' | 'high';

export type CompassPoint = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type HumidityLevel = 'dry' | 'average' | 'humid';

// ── Requests: conditions, placement, constraints ───────────────────

export interface HumidityReading {
  /** dry <40%, average 40–60%, humid >60%. */
  level: HumidityLevel;
  /** 0–100; only when the user actually has a hygrometer. */
  percent?: number;
}

export interface ClimateZone {
  system: 'USDA' | 'RHS' | 'other';
  /** "7b", "H4" — non-empty, max 8 characters. */
  zone: string;
}

/**
 * The house or garden in general — the single biggest quality lever in
 * the API. Without it the model cannot judge hardiness and the
 * outdoor-only response blocks come back `null`.
 *
 * The branch is **strictly validated**: sending `outdoor` alongside
 * `setting: 'indoor'` is a 400, not a silent ignore.
 */
export interface LocalConditions {
  setting: 'indoor' | 'outdoor';
  /** Required iff `setting === 'indoor'`; must be absent otherwise. */
  indoor?: {
    humidity: HumidityReading;
  };
  /** Required iff `setting === 'outdoor'`; must be absent otherwise. */
  outdoor?: {
    climateZone: ClimateZone;
    windExposure: 'sheltered' | 'normal' | 'windy';
    soilTexture?: SoilTexture;
    /** `'unknown'` is a real answer — send it rather than omitting. */
    soilPh?: SoilPhBand | 'unknown';
    drainage?: Drainage;
    /** Winter waterlogging — not the same as a permanent bog. */
    floodsSeasonally?: boolean;
    /** Salt spray. */
    coastal?: boolean;
  };
  /** Defaults to northern server-side. */
  hemisphere?: 'northern' | 'southern';
}

/**
 * The exact spot, layered over `LocalConditions` — send only what
 * differs. Spot data always wins: `humidityOverride` beats house
 * humidity, `windOverride` beats general exposure, `temperatureOffset`
 * shifts the effective zone.
 *
 * Exactly one branch, and it must agree with `conditions.setting`. With
 * no `conditions` at all, the branch sent here *defines* the setting.
 */
export interface SuggestPlacement {
  indoor?: {
    windowDistance: 'windowsill' | 'within_1m' | '1_to_3m' | 'over_3m';
    /** 0–24. */
    directSunHours: number;
    windowDirection?: CompassPoint;
    humidityOverride?: HumidityReading;
  };
  outdoor?: {
    /** 0–24. */
    directSunHours: number;
    sunDirection: CompassPoint;
    windOverride?: 'sheltered' | 'normal' | 'windy';
    temperatureOffset?: { direction: 'warmer' | 'colder'; approxC?: number };
    availableWidthCm?: number;
    availableHeightCm?: number;
  };
}

export type SuggestPurpose =
  | 'ornamental_foliage'
  | 'flowering'
  | 'edible'
  | 'fragrant'
  | 'screening'
  | 'ground_cover';

/**
 * Hard filters are enforced **after** the model responds, so they hold
 * even when the prompt is ignored — which is why `candidates` can come
 * back shorter than asked for, or empty.
 *
 * An *unknown* value never causes a drop: `hardiness: null` cannot prove
 * a violation, so such a candidate survives `mustSurviveWinterOutdoors`.
 * Re-check any promise made on screen (§5.3).
 */
export interface SuggestConstraints {
  petSafeRequired?: boolean;
  childSafeRequired?: boolean;
  potOnly?: boolean;
  mustSurviveWinterOutdoors?: boolean;
  evergreenRequired?: boolean;
  excludeRunners?: boolean;
  maxHeightCm?: number;
  maxSpreadCm?: number;

  // Preferences — these shape the match score, they do not filter.
  effort?: 'low' | 'medium' | 'any';
  purpose?: SuggestPurpose[];
  preferredPlantTypes?: PlantType[];
}

// ── Responses: shared objects ──────────────────────────────────────

/**
 * Regional synonyms for one plant, folded together server-side so
 * "Ice plant", "Pigface" and "Noon flower" arrive as a single card.
 * `alsoKnownAs` never repeats `commonName`, and is worth surfacing —
 * it's how someone recognises a plant they know by a local name.
 */
export interface PlantIdentity {
  commonName: string;
  alsoKnownAs: string[];
  /** Binomial, e.g. "Lavandula angustifolia". The profile cache key. */
  botanicalName: string;
  genus: string;
  family: string;
  cultivar: string | null;
}

/** identify only — "how sure are you this IS my plant?" */
export interface Certainty {
  score: number;
  band: 'very_high' | 'high' | 'medium';
}

/** suggest only — "how well does this suit my spot?" */
export interface MatchScore {
  score: number;
  band: 'excellent' | 'good' | 'fair';
}

export interface Range {
  min: number;
  max: number;
}

export interface SizeSpec {
  matureHeightCm: Range;
  matureSpreadCm: Range;
  /**
   * No natural limit (creeping groundcovers, runners). When true, treat
   * `matureSpreadCm.max` as "size after a few years", not a lifetime cap.
   */
  spreadIndefinite: boolean;
  yearsToMature: number | null;
  /** Climbers — height is whatever support it's given. */
  supportRequired: boolean;
  plantingSpacingCm: number | null;
}

/**
 * Two scales, because `bright_indirect` is meaningless outdoors and
 * "full sun" behind glass isn't full sun. Exactly one of
 * `outdoor`/`indoor` is non-null, matching the request's setting.
 */
export interface SunSpec {
  /** Nursery standard: full sun 6h+, partial sun 4–6, partial shade 2–4. */
  outdoor: 'full_sun' | 'partial_sun' | 'partial_shade' | 'full_shade' | null;
  indoor: 'bright_indirect' | 'medium_light' | 'low_light' | null;
  /** Always set. Prefer this over the enum when matching to a real spot. */
  minDirectHours: number;
  /** `null` = no upper bound. Always >= `minDirectHours`. */
  maxDirectHours: number | null;
  /** `false` = scorches behind glass or in open beds. */
  toleratesMiddaySun: boolean;
  note: string | null;
}

/**
 * pH is banded, not numeric: the actionable question is "will this
 * survive in my soil", and almost nobody has tested to a decimal.
 *
 * `phTolerated === ['acidic']` is the **ericaceous** case (rhododendron,
 * camellia, blueberry). Those don't sulk in alkaline soil, they die of
 * lime-induced chlorosis — worth a hard warning.
 */
export interface SoilSummary {
  /** Best first, never empty. */
  texturesTolerated: SoilTexture[];
  drainageTolerated: Drainage[];
  phTolerated: SoilPhBand[];
  /** Always a member of `phTolerated`. */
  phPreferred: SoilPhBand;
}

/** Profile-only additions to {@link SoilSummary}. */
export interface SoilSpec extends SoilSummary {
  /** Separate axis from drainage — "moist but well-drained" is normal. */
  moisturePreferred: 'dry' | 'average' | 'moist' | 'wet';
  /** `tolerant` = bog or marginal planting. */
  waterloggingTolerance: 'none' | 'occasional' | 'tolerant';
  /** Display detail only; the bands above are what matter. */
  phRange: Range | null;
  /** A pot has a mix; an area has a texture. Different questions. */
  pottingMix: 'standard' | 'ericaceous' | 'cactus_succulent' | 'orchid_bark' | null;
  amendment: string | null;
}

/**
 * Toxicity and physical hazards together, because "is this safe near my
 * kids and pets" is one question. `notes` is non-null **only** when some
 * flag is true, so a non-null `notes` is always a real warning.
 */
export interface SafetySpec {
  toxicToCats: boolean;
  toxicToDogs: boolean;
  toxicToHumans: boolean;
  thorny: boolean;
  notes: string | null;
}

/**
 * `null` unless the request said outdoor **and** `lifecycle` is
 * `perennial`. A `null` means *unknown*, never "not hardy" — the server
 * refuses to guess a verdict that could kill a plant. Show nothing.
 */
export interface HardinessSummary {
  /** Judged against the user's own zone. */
  survivesWinterOutdoors: boolean;
  /** In the user's zone system, e.g. "6a". */
  hardyToZone: string | null;
  /** Within ~1 zone of the limit. Always arrives with `needsCover: true`. */
  borderline: boolean;
}

/**
 * Profile-only additions. The two branches are mutually exclusive and
 * server-enforced, so switching on `survivesWinterOutdoors` needs no
 * defensive checks (§6.8).
 */
export interface HardinessSpec extends HardinessSummary {
  /** Non-null iff `survivesWinterOutdoors`. */
  needsCover: boolean | null;
  coverMethod: 'mulch' | 'fleece_wrap' | 'move_to_sheltered_spot' | null;
  /** Non-null iff `!survivesWinterOutdoors`. */
  canOverwinterIndoors: boolean | null;
  /** Non-null iff `canOverwinterIndoors`. */
  overwintering: {
    minTempC: number;
    /** Always >= `minTempC`. */
    maxTempC: number;
    light: 'dark_ok' | 'bright';
    notes: string;
  } | null;
}

// ── Responses: list ────────────────────────────────────────────────

/**
 * What a card draws and what a filter needs — deliberately lean. The
 * schedulable cadence is on {@link PlantProfile}, not here.
 */
export interface CandidateSummary {
  identity: PlantIdentity;
  /** Non-null on identify, null on suggest. */
  certainty: Certainty | null;
  /** Non-null on suggest, null on identify. */
  match: MatchScore | null;
  /** One line: what it is plus the deciding feature. */
  headline: string;
  difficulty: Difficulty;
  plantType: PlantType;
  lifecycle: Lifecycle;
  foliageRetention: FoliageRetention;
  growthRate: GrowthRate;
  spreadHabit: SpreadHabit;
  size: SizeSpec;
  sun: SunSpec;
  soil: SoilSummary;
  /** The drop icon. The cadence is in the profile. */
  wateringNeed: WateringNeed;
  safety: SafetySpec;
  hardiness: HardinessSummary | null;
  potSuitable: boolean;
  /**
   * identify only — the single most useful extra photo or detail that
   * would raise certainty. Kept out of `headline` so it can be a button.
   */
  disambiguation: string | null;
}

export type IdentifyOutcome = 'identified' | 'uncertain' | 'no_plant_detected';
export type SuggestOutcome = 'ok' | 'no_matches';

export interface IdentifyResponse {
  schemaVersion: number;
  outcome: IdentifyOutcome;
  /** 1–5 when `identified`, empty otherwise. */
  candidates: CandidateSummary[];
  /** What would help, when not identified. */
  guidance: string | null;
}

export interface SuggestResponse {
  schemaVersion: number;
  outcome: SuggestOutcome;
  /** Up to 8, best first. */
  candidates: CandidateSummary[];
  guidance: string | null;
}

// ── Responses: profile ─────────────────────────────────────────────

/**
 * Reminder-ready watering.
 *
 * Server-side cadence guarantee: exactly one of
 * `everyNDays`/`timesPerWeek` is non-null and matches `patternType`,
 * both integers in range. The occurrence generator can never receive a
 * zero or negative step.
 */
export interface WateringSpec {
  need: WateringNeed;
  patternType: 'EVERY_N_DAYS' | 'TIMES_PER_WEEK';
  /** Integer 1–60, set iff `EVERY_N_DAYS`. */
  everyNDays: number | null;
  /** Integer 1–7, set iff `TIMES_PER_WEEK`. */
  timesPerWeek: number | null;
  /**
   * Multiplier on the **interval**, not the frequency: 1 unchanged,
   * 2 half as often, **0 = stop watering entirely** while dormant.
   * Treat 0 as *suspend the reminder*, never "every 0 days".
   */
  winterFactor: number;
  amount: 'light' | 'moderate' | 'thorough';
  method: 'top' | 'bottom' | 'soak_and_dry' | 'keep_evenly_moist' | 'misting_only';
  checkBeforeWatering: string;
  /** A newly planted specimen needs a denser schedule for this long. */
  establishmentWeeks: number | null;
  /**
   * True = an established outdoor specimen needs no routine watering in
   * this climate. Don't create a perpetual reminder for those.
   */
  rainfallSufficientWhenEstablished: boolean;
}

/**
 * Present indoors too — every houseplant is potted, so pot sizing
 * matters more indoors, not less. Only `frostProofPotNeeded` is
 * outdoor-specific: a plant can be hardy in the ground and still die in
 * a pot that freezes through.
 */
export interface ContainerSpec {
  potSuitable: boolean;
  /** Null when `potSuitable` is false. */
  minPot: { diameterCm: number; depthCm: number; volumeL: number | null } | null;
  /** Outdoor only — null indoors. */
  frostProofPotNeeded: boolean | null;
  repotEveryYears: number | null;
  notes: string | null;
}

/**
 * The contract specifies these blocks' shape but not their enum values,
 * so they are typed as strings rather than guessed at. Narrow them once
 * the backend documents the vocabulary.
 */
export interface HumiditySpec {
  preferred: string;
  toleratesDryAir: boolean;
  boost: string | null;
}

/** See the note on {@link HumiditySpec} about the unspecified enums. */
export interface ExposureSpec {
  windTolerance: string;
  saltTolerance: string;
}

/**
 * Optional blocks are `null` rather than hollow: `flowering: null` means
 * "not grown for flowers", `pruning: null` means "needs none".
 */
export interface PlantProfile {
  identity: PlantIdentity;
  /** 2–4 sentences, including the common mistake. Free text. */
  summary: string;
  difficulty: Difficulty;
  plantType: PlantType;
  lifecycle: Lifecycle;
  foliageRetention: FoliageRetention;
  growthRate: GrowthRate;
  spreadHabit: SpreadHabit;
  size: SizeSpec;
  sun: SunSpec;
  soil: SoilSpec;
  watering: WateringSpec;
  humidity: HumiditySpec;
  temperature: { idealMinC: number; idealMaxC: number; survivalMinC: number };
  safety: SafetySpec;
  exposure: ExposureSpec;
  container: ContainerSpec;
  hardiness: HardinessSpec | null;
  flowering: { seasons: Season[]; colors: string[]; fragrant: boolean } | null;
  pruning: { seasons: Season[]; note: string } | null;
  /** "Plant in autumn" — feeds reminders. */
  plantingSeasons: Season[];
  edible: { parts: string[]; harvestSeasons: Season[] } | null;
  wildlifeValue: Array<'pollinators' | 'birds' | 'butterflies'>;
  companionNotes: string | null;
  /** 0–4, specific to this location. */
  commonProblems: string[];
}

export interface PlantProfileResponse {
  schemaVersion: number;
  profile: PlantProfile;
}
