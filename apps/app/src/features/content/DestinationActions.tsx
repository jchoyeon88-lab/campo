import { StyleSheet, View } from 'react-native';
import type { Destination } from '../../state/model.ts';
import { useAppActions, useAppSelector } from '../../state/AppState.tsx';
import { ActionCell, ActionRow, Button, Caption } from '../../ui/kit.tsx';
import { theme as t } from '../../ui/theme.ts';

export function DestinationActions({ destination, canNavigate = true }: { destination: Destination; canNavigate?: boolean }) {
  const { dispatch } = useAppActions();
  const favorite = useAppSelector((s) => s.favorites.some((item) => item.key === destination.key));
  return <View>
    <ActionRow>
      <ActionCell><Button disabled={!canNavigate} title="여기까지 길찾기" onPress={() => dispatch({ type: 'navigate', destination })} /></ActionCell>
      <ActionCell><Button secondary title={favorite ? '즐겨찾기 해제' : '즐겨찾기 추가'} onPress={() => dispatch({ type: 'favorite', destination })} /></ActionCell>
    </ActionRow>
    <View accessibilityLiveRegion="polite" style={favorite && st.status}>
      {favorite && <Caption>내정보의 즐겨찾기에서 확인하실 수 있습니다.</Caption>}
    </View>
  </View>;
}

const st = StyleSheet.create({
  status: { marginTop: t.space.sm },
});
