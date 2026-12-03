import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { SourceProps } from '../content/SourceNotice.tsx';
import { selectEssays } from '../content/selectors.ts';
import type { ContentData, EssaySession } from '../content/types.ts';
import { essayDestination } from '../content/destinations.ts';
import { DestinationActions } from '../content/DestinationActions.tsx';
import { useAppSelector } from '../../state/AppState.tsx';
import { useScreenBack } from '../../ui/useScreenBack.ts';
import { Badge, Body, Bullets, Button, Caption, Card, Chips, Divider, Empty, Hero, HeroStat, HeroStats, Page, SearchField, SectionHeader, Segmented, s } from '../../ui/kit.tsx';
import { screenLayout } from '../../ui/layout.ts';
import { theme as t } from '../../ui/theme.ts';
import { shortDate } from '../festival/guide.ts';
import { EssayChecklist } from './EssayChecklist.tsx';
import { checkInSchedule } from './time.ts';

const EMPTY_CHECKS: readonly string[] = [];

export function EssayScreen({ data, active = true, sourceMode = 'demo', sourceNotice = null, onReload, reloading = false }: {
  data: ContentData; active?: boolean; reloading?: boolean;
} & SourceProps) {
  const lastEstimate = useAppSelector((s) => s.lastEstimate);
  const [date, setDate] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, readonly string[]>>({});
  const dates = [...new Set(data.essays.map((row) => row.examDate))].sort();
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const currentDate = date && dates.includes(date) ? date : dates.find((value) => value >= today) ?? dates[0] ?? '';
  const dayItems = currentDate ? selectEssays(data, currentDate, '') : [];
  const items = currentDate ? selectEssays(data, currentDate, query) : [];
  const dayCount = dayItems.length;
  const labels = Object.fromEntries(dates.map((value) => [value, shortDate(value)]));
  const firstCheckIn = dayItems.flatMap((row) => row.checkInBy ? [row.checkInBy] : []).sort()[0];
  const selected = data.essays.find((row) => row.id === selectedId);
  const demo = sourceMode === 'demo';
  const back = useCallback(() => setSelectedId(null), []);
  useScreenBack(active && !!selected, back);
  const travel = selected?.destinationNodeId && lastEstimate?.nodeId === selected.destinationNodeId ? lastEstimate.timeSec : null;
  // Scope checks to the source, exam, date and room so data refreshes cannot transfer checks to a different session.
  const scope = selected ? JSON.stringify([sourceMode, selected.id, selected.examDate, selected.startsAt, selected.buildingCode, selected.roomLabel, selected.destinationNodeId]) : '';
  function toggle(id: string) {
    setChecks((old) => {
      const current = old[scope] ?? EMPTY_CHECKS;
      return { ...old, [scope]: current.includes(id) ? current.filter((value) => value !== id) : [...current, id] };
    });
  }
  return <Page quiet resetKey={selected?.id ?? null} eyebrow={selected?.seasonLabel ?? dayItems[0]?.seasonLabel ?? ''} title="논술 안내"
    subtitle={selected ? '' : '시험 시간·입실 마감·고사장 길찾기'}>
    {selected && <View style={st.back}><Pressable accessibilityRole="button" accessibilityLabel="시험 목록으로" onPress={back} style={st.backButton}>
      <Text style={s.link}>←  시험 목록으로</Text>
    </Pressable></View>}
    {(demo || sourceNotice) && <View style={[st.card, demo && st.demoNotice]} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={[s.bodyStrong, demo && { color: t.tone.amber.fg }]}>{demo ? '예시 정보 안내' : '데이터 출처 안내'}</Text>
      <Body>{demo ? `${sourceNotice ?? '예시 정보를 표시합니다.'} 실제 시험 일정·고사장·준비물은 학교 공식 공지를 확인해 주세요.` : sourceNotice}</Body>
      {sourceNotice && onReload && <View style={st.back}>
        <Button compact secondary disabled={reloading} title={reloading ? '불러오는 중…' : '다시 불러오기'} onPress={onReload} />
      </View>}
    </View>}
    {selected ? <EssayDetail key={scope} exam={selected} demo={demo} past={selected.examDate < today} travel={travel}
      checked={checks[scope] ?? EMPTY_CHECKS} onToggle={toggle} /> : <>
      {dates.length > 0 && (dates.length <= 4
        ? <Segmented label="시험 날짜" values={dates} value={currentDate} onChange={setDate} labels={labels} />
        : <Chips values={dates} value={currentDate} onChange={setDate} />)}
      {dates.length > 0 && <Hero eyebrow={`${shortDate(currentDate)} 시험`} title={`${dayCount}개 시험이 있습니다`} subtitle="시험을 고르면 고사장 위치와 입실 체크리스트를 볼 수 있습니다.">
        <HeroStats>
          <HeroStat value={firstCheckIn ?? '공지 전'} label="가장 이른 입실 마감" />
          <HeroStat value={`${dayCount}개`} label="이날 시험" />
        </HeroStats>
      </Hero>}
      <SearchField label="시험·고사장 검색" placeholder="계열·건물·호실 검색" value={query} onChangeText={setQuery} />
      {items.length === 0 && <Empty message={sourceMode === 'live' && data.essays.length === 0 ? '공개된 논술 일정이 아직 없습니다.' : '조건에 맞는 시험이 없습니다. 날짜나 검색어를 바꿔 주세요.'} />}
      {items.length > 0 && <SectionHeader title="시험 목록" trailing={<Badge label={`${items.length}개`} tone="navy" />} />}
      {items.map((item) => <ExamRow key={item.id} exam={item} onOpen={() => setSelectedId(item.id)} />)}
    </>}
  </Page>;
}

function ExamRow({ exam, onOpen }: { exam: EssaySession; onOpen: () => void }) {
  return <Card style={st.row}>
    <View style={st.rowHead}>
      <View style={st.timeBox}><Text style={st.timeStart}>{exam.startsAt}</Text><Text style={st.timeEnd}>~{exam.endsAt}</Text></View>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={st.title}>{exam.trackLabel}</Text>
        <View style={st.wrap}>
          <Badge label={`입실 ${exam.checkInBy ?? '미정'}`} tone="red" />
          <Badge label={[exam.buildingCode, exam.roomLabel].filter(Boolean).join(' · ') || '고사장 미정'} tone="navy" />
        </View>
        {exam.items.length > 0 && <Caption>준비물: {exam.items.slice(0, 2).join(' · ')}{exam.items.length > 2 ? ` 외 ${exam.items.length - 2}개` : ''}</Caption>}
      </View>
    </View>
    <Button compact secondary title="고사장 상세 보기" onPress={onOpen} />
  </Card>;
}

function EssayDetail({ exam, demo, past, travel, checked, onToggle }: {
  exam: EssaySession; demo: boolean; past: boolean; travel: number | null;
  checked: readonly string[]; onToggle: (id: string) => void;
}) {
  const window = useWindowDimensions();
  const stack = screenLayout(window.width, window.height, window.fontScale).stackActions;
  const schedule = checkInSchedule(exam.examDate, exam.checkInBy, travel);
  const hasSchedule = typeof schedule !== 'string';
  const entries = hasSchedule ? [
    ...(schedule.departure ? [{ id: `depart:${schedule.departure}`, time: schedule.departure, label: '출발하기 (권장 시각)' }] : []),
    { id: `arrival:${schedule.arrival}`, time: schedule.arrival, label: '고사장 건물 도착 (마감 30분 전)' },
    { id: `room:${schedule.room}`, time: schedule.room, label: '고사실·준비물 확인 (마감 10분 전)' },
  ] : [];
  return <>
    <View style={st.venue}>
      <View style={st.wrap}>
        {demo && <Badge label="예시" tone="amber" />}
        {past && <Badge label="지난 시험" />}
      </View>
      <Text accessibilityRole="header" style={st.venueTitle}>{[exam.buildingCode, exam.roomLabel].filter(Boolean).join(' · ') || '고사장 미정'}</Text>
      <View style={[st.venueTimes, stack && st.stacked]}>
        <View style={st.timeCell}><Text style={st.venueMeta}>입실 마감</Text><Text style={[st.venueTime, st.venueDeadline]}>{hasSchedule ? exam.checkInBy : '공지 확인'}</Text></View>
        <View style={st.timeCell}><Text style={st.venueMeta}>시험 시간</Text><Text style={st.venueTime}>{exam.startsAt}–{exam.endsAt}</Text></View>
      </View>
      <Text style={st.venueMeta}>{exam.examDate} · {exam.trackLabel}</Text>
    </View>
    <View style={st.warning}>
      <Text accessible={false} importantForAccessibility="no" style={st.redText}>!</Text>
      <Text style={[st.redText, st.warningCopy]}>{hasSchedule
        ? `${demo ? '예시 · ' : ''}${exam.checkInBy} 이후에는 입실이 제한될 수 있습니다.`
        : '입실 마감 시각은 공식 공지를 확인해 주세요.'}</Text>
    </View>
    <Card style={st.card}><DestinationActions destination={essayDestination(exam, demo)} /></Card>
    <EssayChecklist title="준비물·유의사항" entries={exam.items.map((label, index) => ({ id: `item:${index}:${label}`, label }))}
      checked={checked} onToggle={onToggle} completion="준비물을 모두 확인하셨습니다."
      before={!exam.items.length && <Body>준비물 안내가 아직 없습니다.</Body>}>
      {exam.notices.length > 0 && <><Divider /><Bullets items={exam.notices} /></>}
    </EssayChecklist>
    <EssayChecklist title="입실 동선 체크리스트" entries={entries} checked={checked} onToggle={onToggle}
      completion="입실 동선을 모두 확인하셨습니다."
      before={<Caption>{hasSchedule ? (schedule.departure
        ? `예상 이동 시간 약 ${Math.ceil((travel ?? 0) / 60)}분을 반영했습니다. 여유를 두고 출발해 주세요.`
        : '출발지를 선택하고 길찾기를 완료하면 권장 출발 시각을 확인할 수 있습니다.') : schedule}</Caption>}>
      {hasSchedule && <><Divider /><Text style={st.redText}>{schedule.deadline} · 입실 마감{demo ? ' 예시' : ''}</Text></>}
    </EssayChecklist>
  </>;
}

const st = StyleSheet.create({
  card: { padding: 14, gap: t.space.sm, borderRadius: t.radii.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  row: { padding: 14, gap: 10 },
  rowHead: { flexDirection: 'row', gap: 12 },
  timeBox: { width: 72, borderRadius: 14, paddingVertical: 10, alignItems: 'center', backgroundColor: t.color.soft },
  timeStart: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: t.color.primary },
  timeEnd: { fontSize: 12, lineHeight: 16, color: t.color.muted, fontWeight: '600' },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: t.color.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm },
  back: { alignSelf: 'flex-start' },
  backButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: t.space.sm },
  demoNotice: { backgroundColor: t.tone.amber.bg },
  venue: { backgroundColor: t.color.text, borderRadius: t.radii.hero, padding: t.space.md, gap: t.space.sm, borderTopWidth: 1, borderTopColor: t.glass.heroRim },
  venueTitle: { fontSize: t.type.title, fontWeight: '800', color: '#FFFFFF' },
  venueTimes: { flexDirection: 'row', gap: t.space.sm },
  timeCell: { flexGrow: 1, flexShrink: 1, minWidth: 0, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: t.radii.field, padding: t.space.sm, gap: 2 },
  venueMeta: { color: t.glass.onHero, fontSize: t.type.small },
  venueTime: { color: '#FFFFFF', fontSize: t.type.heading, fontWeight: '800' },
  venueDeadline: { color: '#FFD0CF' },
  warning: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: t.space.sm, borderRadius: t.radii.field, backgroundColor: t.tone.red.bg },
  warningCopy: { flex: 1, lineHeight: 20 },
  redText: { color: t.tone.red.fg, fontWeight: '800' },
  stacked: { flexDirection: 'column' },

});
