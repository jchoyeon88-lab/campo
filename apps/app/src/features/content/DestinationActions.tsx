import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Destination } from '../../state/model.ts';
import { useAppActions, useAppSelector } from '../../state/AppState.tsx';
import { ActionCell, ActionRow, Button, Caption } from '../../ui/kit.tsx';
import { theme as t } from '../../ui/theme.ts';

export function DestinationActions({ destination, star = false, canNavigate = true }: { destination: Destination; star?: boolean; canNavigate?: boolean }) {
  const { dispatch } = useAppActions();
  const favorite = useAppSelector((s) => s.favorites.some((item) => item.key === destination.key));
  const [favoriteChanged, setFavoriteChanged] = useState(false);
  const favoriteLabel = favorite ? '즐겨찾기 해제' : '즐겨찾기 추가';
  const toggleFavorite = () => {
    dispatch({ type: 'favorite', destination });
    setFavoriteChanged(true);
  };
  return <View>
    <ActionRow>
      <ActionCell><Button disabled={!canNavigate} title="여기까지 길찾기" onPress={() => dispatch({ type: 'navigate', destination })} /></ActionCell>
      <ActionCell>{star
        ? <Pressable accessibilityRole="button" accessibilityLabel={favoriteLabel} accessibilityState={{ selected: favorite }}
            style={({ pressed }) => [st.starButton, pressed && { backgroundColor: t.color.soft }]} onPress={toggleFavorite}>
            <Text style={st.star}>{favorite ? '★' : '☆'}</Text>
          </Pressable>
        : <Button secondary title={favoriteLabel} onPress={toggleFavorite} />}</ActionCell>
    </ActionRow>
    <View accessibilityLiveRegion="polite" style={(favorite || (star && favoriteChanged)) && st.status}>
      {favorite && <Caption>{star && favoriteChanged ? '내정보의 즐겨찾기에 저장했습니다.' : '내정보의 즐겨찾기에서 확인하실 수 있습니다.'}</Caption>}
      {star && favoriteChanged && !favorite && <Caption>즐겨찾기를 해제했습니다.</Caption>}
    </View>
  </View>;
}

const st = StyleSheet.create({
  starButton: { minHeight: 44, flexGrow: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    borderColor: t.color.border, borderRadius: t.radii.button, backgroundColor: t.color.surface },
  star: { color: t.color.primary, fontSize: 24, lineHeight: 30 },
  status: { marginTop: t.space.sm },
});
