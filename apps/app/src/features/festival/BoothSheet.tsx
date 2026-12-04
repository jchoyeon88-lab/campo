// 메인 지도에서 축제 부스 블록을 누르면 뜨는 아래 시트.
// 날짜 칩(1일차·2일차·3일차, 처음은 오늘 또는 1일차) → 제목·운영일·위치. 상세(글·사진)가 있을 때만 ▾가 보이고,
// 누르면 시트가 커지며 블로그처럼 글과 사진을 스크롤해 읽는다. 고르는 규칙은 boothInfo.ts(Node 테스트).
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ContentData } from '../content/types.ts';
import { theme as t } from '../../ui/theme.ts';
import { boothInfoForDay, boothSheetModel, localDateKey } from './boothInfo.ts';

export interface BoothSheetProps {
  boothId: string;
  name: string;
  location: string;
  color?: string | null;
  content: Pick<ContentData, 'festivals' | 'days' | 'boothEntries'> | null;
  maxWidth: number;
  /** 펼쳤을 때 시트 높이의 상한(px). */
  maxHeight: number;
  onClose: () => void;
}

export function BoothSheet({ boothId, name, location, color, content, maxWidth, maxHeight, onClose }: BoothSheetProps) {
  const today = localDateKey();
  const model = useMemo(() => boothSheetModel(content, boothId, today), [content, boothId, today]);
  const [dayId, setDayId] = useState<string | null>(model.defaultDayId);
  const [open, setOpen] = useState(false);
  // 다른 부스를 누르면 날짜·펼침을 처음으로 돌린다.
  useEffect(() => { setDayId(model.defaultDayId); setOpen(false); }, [boothId, model.defaultDayId]);
  const info = model.festival && dayId ? boothInfoForDay(content?.boothEntries ?? [], model.festival.id, boothId, dayId, model.chips) : null;
  const expanded = open && info?.hasDetail === true;
  const title = info?.closed ? '이날은 운영하지 않습니다' : info?.title ?? name;

  return <View style={[s.card, { maxWidth }, expanded && { maxHeight }]} accessibilityLabel="축제 부스">
    <View style={s.header}>
      <View style={[s.bar, { backgroundColor: color ?? '#0EA5E9' }]} />
      <View style={s.text} accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" numberOfLines={2} style={s.title}>{title}</Text>
        {/* 날짜 제목이 부스 이름과 다를 때(또는 쉬는 날)만 부스 이름을 아래에 한 번 더 적는다. */}
        {((info?.title && info.title !== name) || info?.closed) && <Text numberOfLines={2} style={s.sub}>{name}</Text>}
      </View>
      {info?.hasDetail && <Pressable accessibilityRole="button" accessibilityLabel={expanded ? '상세 접기' : '상세 펼치기'} accessibilityState={{ expanded }} hitSlop={8} onPress={() => setOpen((v) => !v)} style={({ pressed }) => [s.arrow, pressed && { opacity: 0.6 }]}>
        <Text style={s.arrowText}>{expanded ? '▴' : '▾'}</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8} onPress={onClose} style={({ pressed }) => [s.close, pressed && { opacity: 0.6 }]}>
        <Text style={s.closeText}>닫기</Text>
      </Pressable>
    </View>
    {model.chips.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {model.chips.map((chip) => {
        const on = chip.dayId === dayId;
        return <Pressable key={chip.dayId} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${chip.label} ${chip.date}`} onPress={() => setDayId(chip.dayId)} style={[s.chip, on && s.chipOn]}>
          <Text style={[s.chipText, on && s.chipTextOn]}>{chip.label}</Text>
        </Pressable>;
      })}
    </ScrollView>}
    <View style={s.meta}>
      <Text style={s.metaLine}><Text style={s.metaKey}>운영일 </Text>{info ? info.openDaysText : model.chips.length > 0 ? '등록된 운영 정보가 없습니다' : '축제 일정이 아직 없습니다'}</Text>
      <Text style={s.metaLine}><Text style={s.metaKey}>위치 </Text>{location}</Text>
    </View>
    {expanded && info && <ScrollView style={s.detail} contentContainerStyle={s.detailInner}>
      {info.body.map((block, i) => block.type === 'text'
        ? <Text key={i} style={s.para}>{block.text}</Text>
        : <View key={i} style={s.figure}>
          <Image source={{ uri: block.url }} resizeMode="cover" accessibilityLabel={block.caption ?? `${name} 사진`}
            style={[s.photo, { aspectRatio: block.width && block.height ? block.width / block.height : 4 / 3 }]} />
          {block.caption ? <Text style={s.photoCaption}>{block.caption}</Text> : null}
        </View>)}
    </ScrollView>}
  </View>;
}

const s = StyleSheet.create({
  card: { width: '100%', alignSelf: 'center', gap: t.space.sm },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: t.space.sm },
  bar: { width: 6, alignSelf: 'stretch', minHeight: 36, borderRadius: 3 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: t.color.text, letterSpacing: -0.3 },
  sub: { fontSize: 13, color: t.color.muted },
  arrow: { minWidth: 40, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.sunken },
  arrowText: { fontSize: 18, fontWeight: '900', color: t.color.text },
  close: { minHeight: 40, paddingHorizontal: 8, justifyContent: 'center' },
  closeText: { fontSize: 15, fontWeight: '700', color: t.color.primary },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: t.color.sunken },
  chipOn: { backgroundColor: t.color.text },
  chipText: { fontSize: 14, fontWeight: '700', color: t.color.text },
  chipTextOn: { color: 'white' },
  meta: { gap: 2 },
  metaLine: { fontSize: 14, lineHeight: 20, color: t.color.text },
  metaKey: { fontWeight: '800', color: t.color.muted },
  detail: { flexGrow: 0 },
  detailInner: { gap: t.space.md, paddingBottom: t.space.md },
  para: { fontSize: 15, lineHeight: 23, color: t.color.text },
  figure: { gap: 4 },
  photo: { width: '100%', borderRadius: 12, backgroundColor: t.color.sunken },
  photoCaption: { fontSize: 12, color: t.color.muted },
});
