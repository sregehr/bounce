import { Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { setSettings } from '@/data/store';
import { engineState, openInput } from '@/engine/engine';
import type { InputState } from '@/engine/types';
import { Txt, s } from './kit';
import { C } from './theme';

// A failed switch, or falling back to the system input, must not overwrite a working preference.
export async function chooseInput(deviceId: string, role: 'gear' | 'mic' = 'mic') {
  await openInput(deviceId, role);
  const { input } = engineState();
  if (input.status === 'ready' && input.deviceId === deviceId) {
    setSettings(role === 'mic' ? { inputId: deviceId } : { beatInputId: deviceId });
  }
}

export function AudioInputs({ input, onSelect }: { input: InputState; onSelect: (id: string) => void }) {
  return (
    <View style={{ borderTopWidth: 1, borderColor: C.line }}>
      {input.inputs.map((device) => {
        const selected = input.deviceId === device.deviceId;
        return (
          <Pressable
            key={device.deviceId}
            accessibilityRole="radio"
            accessibilityLabel={device.label}
            accessibilityState={{ checked: selected }}
            style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: C.line }]}
            onPress={() => onSelect(device.deviceId)}
          >
            <Txt size={15} color={selected ? C.accent : C.text} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
              {device.label}
            </Txt>
            {selected && <Check size={17} color={C.accent} />}
          </Pressable>
        );
      })}
    </View>
  );
}
