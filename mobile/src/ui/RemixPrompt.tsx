import { useState } from 'react';
import { patchProject } from '@/data/store';
import { View } from 'react-native';

import type { Project } from '@/data/model';
import { tempoLine } from '@/data/labels';

import { Btn, Chip, Field, Muted, Txt } from './kit';
import { C } from './theme';

const ideas = {
  Breakbeat:
    'Build a syncopated breakbeat around the main riff. Cut the drums for two beats before the hook, then bring them back with a rolling bass line.',
  'Half time': 'Keep the tempo and switch to a half-time feel. Put the snare on three, open up the low end and let the last chord ring out.',
  Extend:
    'Write an eight-bar bridge that answers the main motif. Strip the first four bars down to keys, then bring the full groove back for the final hook.',
};
type Direction = keyof typeof ideas;

/** Local writing aid. Each direction keeps a separate editable draft with the project. */
export function RemixPrompt({ project }: { project: Project }) {
  const direction = project.remix?.direction ?? 'Breakbeat';
  const drafts = project.remix?.drafts ?? {};
  const save = (direction: Direction, value?: string) =>
    patchProject(
      project.id,
      {
        remix: { direction, drafts: value === undefined ? drafts : { ...drafts, [direction]: value } },
      },
      false,
    );
  const [result, setResult] = useState('');
  const music = tempoLine(project).replace(' · ', ' in ');
  const source = project.takeId ? 'Preserve the vocal phrasing.' : 'Keep it instrumental.';
  const prompt = drafts[direction] ?? [music && `${music}.`, source, ideas[direction]].filter(Boolean).join(' ');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setResult('Copied. Paste it into your music tool.');
    } catch {
      setResult('Select the text above to copy it manually.');
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Txt size={22} w="display" ls={-0.04}>
        Try a direction
      </Txt>
      <Muted size={14}>Edit a prompt for Suno or another AI tool. Copy the prompt separately.</Muted>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {(Object.keys(ideas) as Direction[]).map((name) => (
          <Chip
            key={name}
            label={name}
            on={direction === name}
            onPress={() => {
              save(name);
              setResult('');
            }}
          />
        ))}
      </View>
      <Field
        multiline
        label="Remix prompt"
        value={prompt}
        onChangeText={(value) => {
          save(direction, value);
          setResult('');
        }}
        style={{ minHeight: 156, paddingVertical: 14, lineHeight: 23, textAlignVertical: 'top' }}
      />
      <Btn label="Copy prompt" kind="outline" disabled={!prompt.trim()} onPress={() => void copy()} />
      {!!result && (
        <View accessibilityLiveRegion="polite">
          <Txt size={14} color={C.accent}>
            {result}
          </Txt>
        </View>
      )}
    </View>
  );
}
