import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useAppActions, useAppSelector } from '../../state/AppState.tsx';
import type { DefaultMode, Destination } from '../../state/model.ts';
import { ActionCell, ActionRow, Badge, Body, Button, Caption, Card, Chips, Empty, IconBubble, Notice, Page, SectionHeader, s } from '../../ui/kit.tsx';
import { theme as t, type Tone } from '../../ui/theme.ts';
import { AppInfoScreen } from './AppInfoScreen.tsx';

const PROFILES: { mode: DefaultMode; title: string; description: string; glyph: string }[] = [
  { mode: 'shortest', title: '일반 보행', description: '예상 이동 시간이 짧은 길을 찾습니다. 계단이 포함될 수 있습니다.', glyph: '🚶' },
  { mode: 'step_free', title: '계단 회피', description: '계단 없는 길을 먼저 찾습니다. 찾지 못하면 계단을 줄인 길을 안내할 수 있습니다.', glyph: '↗' },
  { mode: 'wheelchair', title: '휠체어 보행', description: '지도에 표시된 계단과 단차를 피하고 경사를 고려합니다. 현장 여건을 확인해 주세요.', glyph: '♿' },
];
type Permission = { label: string; tone: Tone; detail: string };
const CHECKING: Permission = { label: '확인 중', tone: 'neutral', detail: '위치 권한 상태를 확인하고 있습니다.' };
const KIND: Record<string, { label: string; glyph: string; tone: Tone }> = {
  place: { label: '장소', glyph: '📍', tone: 'blue' }, stall: { label: '부스', glyph: '🎪', tone: 'amber' }, event: { label: '행사', glyph: '📅', tone: 'green' },
};
const kindOf = (kind: string) => KIND[kind] ?? { label: '기타', glyph: '⭐', tone: 'navy' as Tone };
const CATEGORIES = ['전체', '장소', '부스', '행사', '기타'] as const;

export function MeScreen({ active = true, contentMode = 'demo' }: { active?: boolean; contentMode?: 'demo' | 'live' }) {
  const { dispatch } = useAppActions();
  const defaultMode = useAppSelector((s) => s.defaultMode);
  const allFavorites = useAppSelector((s) => s.favorites);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('전체');
  const [removed, setRemoved] = useState<Destination | null>(null);
  useEffect(() => {
    if (permission !== null) return;
    let alive = true;
    async function checkPermission() {
      try {
        const result = await Location.getForegroundPermissionsAsync();
        if (!alive) return;
        setPermission(result.granted ? { label: '허용됨', tone: 'green', detail: '지도에서 내 위치 안내를 사용할 수 있습니다.' }
          : result.canAskAgain ? { label: '미허용', tone: 'amber', detail: '지도에서 필요할 때 요청합니다.' }
          : { label: '거절됨', tone: 'red', detail: '기기 설정에서 변경할 수 있습니다.' });
      } catch {
        if (alive) setPermission({ label: '확인 불가', tone: 'neutral', detail: '위치 권한을 확인하지 못했습니다. 다시 시도해 주세요.' });
      }
    }
    void checkPermission();
    return () => { alive = false; };
  }, [permission]);
  const permissionStatus = permission ?? CHECKING;
  const favorites = allFavorites.filter((item) => category === '전체' || kindOf(item.kind).label === category);
  const currentProfile = PROFILES.find((profile) => profile.mode === defaultMode) ?? PROFILES[0]!;
  const canUndo = removed && !allFavorites.some((item) => item.key === removed.key);
  return <Page quiet title="내정보">
    <View style={[s.hero, st.summary]}>
      <View pointerEvents="none" style={s.heroRim} />
      <Text style={st.summaryLabel}>현재 기본 이동 방식</Text>
      <Text accessibilityRole="header" style={s.heroTitle}>{currentProfile.title}</Text>
      <View style={st.summaryMeta}>
        <Text style={st.summaryLabel}>즐겨찾기 <Text style={st.summaryValue}>{allFavorites.length}개</Text></Text>
        <Text style={st.summaryLabel}>위치 권한 <Text style={st.summaryValue}>{permissionStatus.label}</Text></Text>
      </View>
    </View>

    <View style={st.section}>
      <SectionHeader title="기본 이동 방식" caption="길찾기 결과가 이 방식으로 먼저 계산됩니다." />
      <View accessibilityRole="radiogroup" style={st.section}>{PROFILES.map((profile) => {
        const on = defaultMode === profile.mode;
        return <Pressable key={profile.mode} accessibilityRole="radio" accessibilityLabel={profile.title} accessibilityHint={profile.description} accessibilityState={{ checked: on }} onPress={() => { if (!on) dispatch({ type: 'mode', mode: profile.mode }); }} style={({ pressed }) => [st.mode, on && st.modeOn, pressed && st.pressed]}>
          <IconBubble glyph={profile.glyph} tone={on ? 'blue' : 'neutral'} size={44} />
          <View style={st.rowContent}><Text style={st.rowTitle}>{profile.title}</Text><Text style={st.modeDesc}>{profile.description}</Text></View>
          <View importantForAccessibility="no-hide-descendants" style={[st.radio, on && st.radioOn]}>{on && <View style={st.radioDot} />}</View>
        </Pressable>;
      })}</View>
    </View>

    <View style={st.section}>
      <SectionHeader title="즐겨찾기" trailing={<Badge label={`전체 ${allFavorites.length}개`} tone="navy" />} />
      <Chips values={CATEGORIES} value={category} onChange={setCategory} />
      {category !== '전체' && <Text style={st.secondaryText}>{category} {favorites.length}개</Text>}
      <View accessibilityLiveRegion="polite" style={st.section}>
        {canUndo && <>
          <Text style={st.secondaryText}>{removed.name} 즐겨찾기를 해제했습니다.</Text>
          <View style={st.inlineAction}><Button compact secondary title="실행 취소" onPress={() => {
            dispatch({ type: 'favorite', destination: removed });
            setRemoved(null);
          }} /></View>
        </>}
      </View>
      {allFavorites.length === 0 ? <Empty message="아직 담은 항목이 없습니다. 지도 장소나 부스·행사 상세에서 즐겨찾기를 추가해 주세요." />
        : favorites.length === 0 ? <>
          <Empty message="선택한 분류에 담은 즐겨찾기가 없습니다." />
          <Button compact secondary title="전체 보기" onPress={() => setCategory('전체')} />
        </> : <Card style={st.favCard}>
          {favorites.map((item, index) => <FavoriteRow key={item.key} item={item} first={index === 0} onGo={() => dispatch({ type: 'navigate', destination: item })} onRemove={() => {
            dispatch({ type: 'favorite', destination: item });
            setRemoved(item);
          }} />)}
        </Card>}
    </View>

    <View style={st.section}>
      <SectionHeader title="위치·센서 권한" />
      <Card style={st.card}>
        <View style={st.permRow}><Text style={st.rowTitle}>위치 권한</Text><Badge label={permissionStatus.label} tone={permissionStatus.tone} /></View>
        <View accessibilityLiveRegion="polite"><Caption>{permissionStatus.detail}</Caption></View>
        <Body>위치는 지도에서 위치 안내를 시작할 때만 요청하며 앱에서 저장하지 않습니다. 앱이 백그라운드로 가면 추적을 멈춥니다.</Body>
        <ActionRow>
          <ActionCell><Button compact secondary title="권한 다시 확인" disabled={permission === null} onPress={() => setPermission(null)} /></ActionCell>
          <ActionCell><Button compact tone="ghost" title="기기 앱 설정 열기" onPress={() => { void Linking.openSettings().catch(() => setMessage('기기 설정을 열지 못했습니다. 휴대전화의 설정 앱에서 권한을 확인해 주세요.')); }} /></ActionCell>
        </ActionRow>
        {message && <Notice>{message}</Notice>}
      </Card>
    </View>

    <AppInfoScreen contentMode={contentMode} />
  </Page>;
}

function FavoriteRow({ item, first, onGo, onRemove }: { item: Destination; first: boolean; onGo: () => void; onRemove: () => void }) {
  const kind = kindOf(item.kind);
  return <View style={[st.fav, !first && st.favDivider]}>
    <View style={st.favHead}>
      <IconBubble glyph={kind.glyph} tone={kind.tone} size={40} />
      <View style={st.rowContent}>
        <Text style={st.rowTitle}>{item.name}</Text>
        <Text style={st.secondaryText}>{[kind.label, item.campus === 'festival' ? '축제 지도' : '일반 지도', item.demo && '예시', item.locationLabel].filter(Boolean).join(' · ')}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.name} 즐겨찾기 해제`} onPress={onRemove} style={({ pressed }) => [st.starButton, pressed && st.pressed]}>
        <Text allowFontScaling={false} style={st.star}>★</Text>
      </Pressable>
    </View>
    <View style={st.inlineAction}><Button compact title="여기까지 길찾기" onPress={onGo} /></View>
  </View>;
}

const st = StyleSheet.create({
  section: { gap: t.space.sm },
  summary: { padding: t.space.md, gap: t.space.xs },
  summaryLabel: { color: t.glass.onHero, fontSize: t.type.small, lineHeight: 19 },
  summaryMeta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: t.space.md, rowGap: t.space.xs, marginTop: t.space.sm, borderTopWidth: 1, borderColor: t.glass.heroRim, paddingTop: t.space.sm },
  summaryValue: { color: t.color.surface, fontWeight: '800' },
  card: { padding: t.space.md, gap: t.space.sm },
  mode: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: t.space.sm, padding: t.space.md, borderRadius: t.radii.glass, borderWidth: 2, borderColor: t.glass.edge, backgroundColor: t.glass.fill },
  modeOn: { borderColor: t.color.primary, backgroundColor: t.glass.fillStrong },
  rowContent: { flex: 1, minWidth: 0, gap: t.space.xs },
  pressed: { backgroundColor: t.color.soft },
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: t.color.text },
  secondaryText: { fontSize: t.type.small, lineHeight: 19, color: t.color.muted },
  modeDesc: { fontSize: t.type.small, lineHeight: 18, color: t.color.muted },
  radio: { width: 24, height: 24, borderRadius: t.radii.pill, borderWidth: 2, borderColor: t.color.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: t.color.primary }, radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: t.color.primary },
  favCard: { padding: 0, gap: 0 },
  fav: { padding: t.space.md, gap: t.space.sm },
  favDivider: { borderTopWidth: 1, borderColor: t.color.divider },
  favHead: { flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' },
  inlineAction: { alignSelf: 'flex-start', maxWidth: '100%' },
  starButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.color.border, borderRadius: t.radii.button, backgroundColor: t.color.surface },
  star: { color: t.color.primary, fontSize: 24, lineHeight: 30 },
  permRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm },
});
