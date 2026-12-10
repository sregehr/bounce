import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { finishSunoSignIn } from '@/data/suno';
import { Btn, Muted, Screen, TopBar } from '@/ui/kit';

// Where Suno's sign-in comes back to. It finishes the sign-in and goes back to sending the song.
export default function SunoReturn() {
  const { code, state, error, error_description } = useLocalSearchParams<{ code?: string; state?: string; error?: string; error_description?: string }>();
  const [problem, setProblem] = useState<string | null>(error ? error_description || `Suno did not sign you in (${error}).` : null);

  useEffect(() => {
    if (error || !code || !state) return void (!error && setProblem('Nothing came back from Suno. Try again from Share.'));
    finishSunoSignIn(code, state).then(
      (back) => router.replace(`${back}${back.includes('?') ? '&' : '?'}suno=send` as never),
      (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)),
    );
  }, [code, state, error]);

  return (
    <Screen gap={16}>
      <TopBar left="Suno" />
      <Muted size={15}>{problem ?? 'Signing in to Suno…'}</Muted>
      {problem && <Btn label="Back to the song" onPress={() => router.replace('/export')} />}
    </Screen>
  );
}
