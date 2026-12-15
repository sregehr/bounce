import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Txt } from './kit';
import { C } from './theme';
import { tick } from './haptics';

export function Action({
  icon: Icon,
  label,
  onPress,
  variant = 'quiet',
  selected,
  disabled,
  compact,
  style,
  size = 20,
}: {
  icon?: LucideIcon;
  label: string;
  onPress: () => void;
  variant?: 'quiet' | 'primary' | 'outline' | 'rail';
  selected?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  size?: number;
}) {
  const fill = variant === 'primary',
    border = variant === 'outline',
    rail = variant === 'rail';
  const color = fill ? C.bg : selected ? C.accent : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: rail ? 'flex-start' : 'center',
          minWidth: 44,
          minHeight: fill || border ? 54 : 48,
          gap: 9,
          paddingHorizontal: compact ? 0 : rail ? 13 : 9,
          borderWidth: border ? 1 : 0,
          borderColor: hovered ? C.muted : C.borderStrong,
          borderRadius: 8,
          backgroundColor: fill ? (hovered ? C.accentHover : C.accent) : selected && rail ? '#232714' : hovered ? C.surface : 'transparent',
          opacity: disabled ? 0.46 : pressed ? 0.72 : 1,
          transform: [{ scale: pressed ? 0.976 : 1 }],
        },
        style,
      ]}
    >
      {Icon && <Icon size={size} color={color} strokeWidth={1.85} />}
      {!compact && (
        <Txt color={color} w={fill ? 'display' : 'semi'} size={fill ? 17 : 15} style={{ flexShrink: 1 }}>
          {label}
        </Txt>
      )}
    </Pressable>
  );
}

export function Tabs<T extends string>({ items, value, onChange, spread }: { items: readonly T[]; value: T; onChange: (v: T) => void; spread?: boolean }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spread ? 2 : 22, borderBottomWidth: 1, borderColor: C.line }}>
      {items.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityState={{ selected: item === value }}
          onPress={() => {
            if (value !== item) tick();
            onChange(item);
          }}
          style={({ pressed }) => ({
            minHeight: 48,
            flex: spread ? 1 : undefined,
            justifyContent: 'center',
            alignItems: 'center',
            opacity: pressed ? 0.6 : 1,
            borderBottomWidth: 2,
            borderColor: item === value ? C.accent : 'transparent',
          })}
        >
          <Txt w="semi" size={14} color={item === value ? C.accent : C.muted}>
            {item}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}
