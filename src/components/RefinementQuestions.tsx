import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Chip } from './Chip';
import { TextField } from './TextField';
import { questionText } from '../services/locationInterpreter';
import type { InterpretAnswer, RefinementQuestion } from '../api';

/**
 * The follow-up round of the describe-your-garden flow.
 *
 * The server only asks about a **required** field it could not derive —
 * at most three, usually one (the region) — so every question here is
 * genuinely blocking and worth a screen. Anything merely uncertain is
 * assumed instead, and shows up in `assumptions` for the user to correct.
 */
interface Props {
  questions: RefinementQuestion[];
  onSubmit: (answers: InterpretAnswer[]) => void;
  submitting?: boolean;
}

export const RefinementQuestions: React.FC<Props> = ({
  questions,
  onSubmit,
  submitting = false,
}) => {
  const { colors, typography, spacing } = useTheme();
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const complete = useMemo(
    () => questions.every((q) => (answers[q.id] ?? '').trim().length > 0),
    [questions, answers],
  );

  const set = (id: string, value: string) =>
    setAnswers((prev) => ({ ...prev, [id]: value }));

  return (
    <View>
      {questions.map((question) => (
        <View key={question.id} style={{ marginBottom: spacing.lg }}>
          <Text style={[typography.h3, { color: colors.text }]}>
            {/* An unlocalised server fallback is replaced with our own
                copy, keyed on targetField — that is what the flag and
                the field are for. */}
            {questionText(question)}
          </Text>
          {question.why && (
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              {question.why}
            </Text>
          )}

          <View style={{ marginTop: spacing.sm }}>
            {question.answerType === 'single_choice' ? (
              <View style={[styles.chipRow, { gap: spacing.xs }]}>
                {question.options.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    selected={answers[question.id] === option.value}
                    onPress={() => set(question.id, option.value)}
                  />
                ))}
              </View>
            ) : (
              <TextField
                placeholder={
                  question.answerType === 'number' ? 'e.g. 6' : 'e.g. Kaszuby, Poland'
                }
                value={answers[question.id] ?? ''}
                onChangeText={(text) => set(question.id, text)}
                keyboardType={question.answerType === 'number' ? 'numeric' : 'default'}
                editable={!submitting}
              />
            )}
          </View>
        </View>
      ))}

      <Button
        variant="primary"
        label={submitting ? 'Working…' : 'Continue'}
        onPress={() =>
          onSubmit(
            questions.map((q) => ({
              questionId: q.id,
              answer: (answers[q.id] ?? '').trim(),
            })),
          )
        }
        disabled={!complete || submitting}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
});
