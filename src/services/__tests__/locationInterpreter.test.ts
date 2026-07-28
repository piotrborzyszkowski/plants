jest.mock('../../api', () => ({
  __esModule: true,
  ...jest.requireActual('../../api'),
  interpretLocation: jest.fn(),
}));

jest.mock('../../config', () => ({
  __esModule: true,
  environment: { features: { aiAnalysis: true } },
}));

import {
  continueInterpretation,
  questionText,
  startInterpretation,
} from '../locationInterpreter';
import { interpretLocation } from '../../api';
import type { InterpretLocationResponse, RefinementQuestion } from '../../api';

const interpretLocationMock = interpretLocation as jest.Mock;

function question(overrides: Partial<RefinementQuestion> = {}): RefinementQuestion {
  return {
    id: 'region',
    question: 'Which region is this?',
    why: null,
    answerType: 'text',
    options: [],
    targetField: 'conditions.outdoor.climateZone',
    localized: true,
    ...overrides,
  };
}

function response(
  overrides: Partial<InterpretLocationResponse> = {},
): InterpretLocationResponse {
  return {
    schemaVersion: 4,
    outcome: 'resolved',
    conditions: {
      setting: 'outdoor',
      outdoor: {
        climateZone: { system: 'USDA', zone: '7b' },
        windExposure: 'normal',
      },
    },
    placement: null,
    setting: 'outdoor',
    confidence: 'high',
    interpretation: 'A garden in zone 7b.',
    assumptions: [],
    questions: [],
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  interpretLocationMock.mockResolvedValue(response());
});

describe('starting', () => {
  it('sends the description and scope', async () => {
    await startInterpretation({ description: 'Kaszuby', scope: 'general' });
    expect(interpretLocationMock.mock.calls[0][0]).toMatchObject({
      description: 'Kaszuby',
      scope: 'general',
    });
  });

  it('omits answers on the first round rather than sending an empty list', async () => {
    await startInterpretation({ description: 'Kaszuby', scope: 'general' });
    expect(interpretLocationMock.mock.calls[0][0].answers).toBeUndefined();
  });

  it('passes the general conditions an area is a difference from', async () => {
    const general = { setting: 'outdoor' } as never;
    await startInterpretation({
      description: 'shady corner',
      scope: 'area',
      generalConditions: general,
    });
    expect(interpretLocationMock.mock.calls[0][0].generalConditions).toBe(general);
  });
});

describe('refinement rounds', () => {
  it('resends the original description — the call is stateless', async () => {
    interpretLocationMock.mockResolvedValue(
      response({ outcome: 'needs_refinement', conditions: null, questions: [question()] }),
    );
    const first = await startInterpretation({
      description: 'sunny windy slope',
      scope: 'general',
    });

    interpretLocationMock.mockResolvedValue(response());
    await continueInterpretation(first.session, [
      { questionId: 'region', answer: 'Kaszuby' },
    ]);

    expect(interpretLocationMock.mock.calls[1][0]).toMatchObject({
      description: 'sunny windy slope',
      answers: [{ questionId: 'region', answer: 'Kaszuby' }],
    });
  });

  it('accumulates answers across rounds', async () => {
    const first = await startInterpretation({ description: 'a garden', scope: 'general' });
    const second = await continueInterpretation(first.session, [
      { questionId: 'region', answer: 'Kaszuby' },
    ]);
    await continueInterpretation(second.session, [
      { questionId: 'wind', answer: 'windy' },
    ]);

    // Dropping the earlier answer would let the model ask again for
    // something the user has already settled.
    expect(interpretLocationMock.mock.calls[2][0].answers).toEqual([
      { questionId: 'region', answer: 'Kaszuby' },
      { questionId: 'wind', answer: 'windy' },
    ]);
  });

  it('replaces an answer to the same question rather than duplicating it', async () => {
    const first = await startInterpretation({ description: 'a garden', scope: 'general' });
    const second = await continueInterpretation(first.session, [
      { questionId: 'region', answer: 'Kaszuby' },
    ]);
    await continueInterpretation(second.session, [
      { questionId: 'region', answer: 'Gdańsk' },
    ]);

    expect(interpretLocationMock.mock.calls[2][0].answers).toEqual([
      { questionId: 'region', answer: 'Gdańsk' },
    ]);
  });
});

describe('question text', () => {
  it('uses the server text when it was localised', () => {
    expect(questionText(question({ question: 'Gdzie to jest?' }))).toBe('Gdzie to jest?');
  });

  it('substitutes our own copy for the English fallback', () => {
    // `localized: false` marks the server's synthesized fallback, which
    // is English whatever the locale — targetField exists so a client
    // can replace it.
    expect(
      questionText(
        question({
          localized: false,
          question: 'What region is this?',
          targetField: 'conditions.outdoor.climateZone',
        }),
      ),
    ).toBe('Which region or nearest town is this?');
  });

  it('falls back to the server text for a field it does not know', () => {
    expect(
      questionText(
        question({ localized: false, question: 'Something new?', targetField: 'x.y.z' }),
      ),
    ).toBe('Something new?');
  });
});
