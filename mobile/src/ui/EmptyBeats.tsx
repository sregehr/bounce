import { View } from 'react-native';

import { Muted, Txt } from './kit';
import { Sleeve } from './Logo';

export function EmptyBeats({ caption, width = 300 }: { caption?: boolean; width?: number }) {
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <Sleeve width={width} />
      {caption && (
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Txt size={18} w="display" ls={0} center>
            Your beats land here
          </Txt>
          <Muted size={14} center>
            Bring one in and it waits here, ready to rap over.
          </Muted>
        </View>
      )}
    </View>
  );
}
