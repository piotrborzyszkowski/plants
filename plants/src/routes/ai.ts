import { Router, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/cognitoAuth';
import {
  identifyPlant,
  suggestPlantsForArea,
  generateCarePlan,
  AIRefusalError,
  SUPPORTED_MEDIA_TYPES,
  ImageMediaType,
} from '../llm/aiService';

const router = Router();

// Base64 of a ~7.5 MB image — plenty for a phone photo, small enough to keep
// request bodies bounded (express.json limit is set app-wide in app.ts).
const MAX_PHOTO_BASE64_LENGTH = 10 * 1024 * 1024;

function validatePhoto(
  body: { photoBase64?: unknown; mediaType?: unknown },
  res: Response,
): { photoBase64?: string; mediaType?: ImageMediaType } | null {
  if (body.photoBase64 == null) return {};
  if (typeof body.photoBase64 !== 'string' || body.photoBase64.length > MAX_PHOTO_BASE64_LENGTH) {
    res.status(400).json({ error: 'photoBase64 must be a base64 string of at most 10MB' });
    return null;
  }
  if (!SUPPORTED_MEDIA_TYPES.includes(body.mediaType as ImageMediaType)) {
    res.status(400).json({ error: `mediaType must be one of: ${SUPPORTED_MEDIA_TYPES.join(', ')}` });
    return null;
  }
  return { photoBase64: body.photoBase64, mediaType: body.mediaType as ImageMediaType };
}

function handleAIError(err: unknown, res: Response): void {
  if (err instanceof AIRefusalError) {
    res.status(422).json({ error: 'The AI could not process this request' });
    return;
  }
  console.error('[ai] request failed:', err);
  res.status(502).json({ error: 'AI service unavailable' });
}

// POST /v2/ai/identify — F1: identify a plant the user has
router.post('/identify', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const photo = validatePhoto(req.body ?? {}, res);
  if (!photo) return;

  const { textNote, voiceTranscript, areaName, areaDescription, climateContext, locale } = req.body ?? {};
  if (!photo.photoBase64 && !textNote && !voiceTranscript) {
    res.status(400).json({ error: 'Provide a photo, a text note, or a voice transcript' });
    return;
  }

  try {
    const result = await identifyPlant({
      ...photo, textNote, voiceTranscript, areaName, areaDescription, climateContext, locale,
    });
    res.json(result);
  } catch (err) {
    handleAIError(err, res);
  }
});

// POST /v2/ai/suggest — F2: recommend plants for an area ("want" mode)
router.post('/suggest', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const photo = validatePhoto(req.body ?? {}, res);
  if (!photo) return;

  const {
    areaName, areaDescription, existingPlants, textNote, voiceTranscript, climateContext, locale,
  } = req.body ?? {};

  try {
    const result = await suggestPlantsForArea({
      ...photo,
      areaName,
      areaDescription,
      existingPlants: Array.isArray(existingPlants) ? existingPlants.map(String) : undefined,
      textNote,
      voiceTranscript,
      climateContext,
      locale,
    });
    res.json(result);
  } catch (err) {
    handleAIError(err, res);
  }
});

// POST /v2/ai/care-plan — F3: generate a reminder schedule for a plant
router.post('/care-plan', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { plant, area, existingReminders, climateContext, locale } = req.body ?? {};
  if (!plant || typeof plant !== 'object') {
    res.status(400).json({ error: 'plant object is required' });
    return;
  }

  try {
    const result = await generateCarePlan({
      plant,
      area: area && typeof area === 'object' ? area : null,
      existingReminders: Array.isArray(existingReminders) ? existingReminders : [],
      climateContext,
      locale,
    });
    res.json(result);
  } catch (err) {
    handleAIError(err, res);
  }
});

export default router;
