import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SourceProps } from '../content/SourceNotice.tsx';
import { selectEssays } from '../content/selectors.ts';
import type { ContentData, EssaySession } from '../content/types.ts';
import { essayDestination } from '../content/destinations.ts';
import { DestinationActions } from '../content/DestinationActions.tsx';
import { useAppSelector } from '../../state/AppState.tsx';
import { useScreenBack } from '../../ui/useScreenBack.ts';
import { Badge, Body, Bullets, Button, Caption, Card, Chips, Divider, Empty, Hero, HeroStat, HeroStats, Page, SearchField, SectionHeader, Segmented, s } from '../../ui/kit.tsx';
import { theme as t } from '../../ui/theme.ts';
import { shortDate } from '../festival/guide.ts';
import { EssayChecklist } from './EssayChecklist.tsx';
import { checkInSchedule } from './time.ts';

const EMPTY_CHECKS: readonly string[] = [];

export function EssayScreen({ data, active = true, sourceMode = 'demo', sourceNotice = null, onReload, reloading = false }: { data: ContentData; active?: boolean; reloading?: boolean } & SourceProps) {
  const demo = sourceMode === 'demo';
  const lastEstimate = useAppSelector((s) => s.lastEstimate);
  const dates = [...new Set(data.essays.map((row) => row.examDate))].sort();
  const [date, setDate] = useState(dates[0] ?? '2026-11-28');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, readonly string[]>>({});
  const selected = data.essays.find((row) => row.id === selectedId);
  const currentDate = dates.includes(date) ? date : dates[0] ?? date;
  const items = selectEssays(data, currentDate, query);
  const dayCount = data.essays.filter((row) => row.examDate === currentDate).length;
  useScreenBack(active && selectedId !== null, useCallback(() => setSelectedId(null), []));
  const travel = selected?.destinationNodeId && lastEstimate?.nodeId === selected.destinationNodeId ? lastEstimate.timeSec : null;
  // Scope checks to the source, exam, date and room so data refreshes cannot transfer checks to a different session.
  const scope = selected ? JSON.stringify([sourceMode, selected.id, selected.examDate, selected.startsAt, selected.buildingCode, selected.roomLabel, selected.destinationNodeId]) : '';
  function toggle(id: string) {
    setChecks((old) => {
      const current = old[scope] ?? EMPTY_CHECKS;
      return { ...old, [scope]: current.includes(id) ? current.filter((value) => value !== id) : [...current, id] };
    });
  }
  const firstCheckIn = data.essays.filter((row) => row.examDate === currentDate && row.checkInBy).map((row) => row.checkInBy!).sort()[0];
  const labels = Object.fromEntries(dates.map((value) => [value, shortDate(value)]));
  return <Page resetKey={`${active}:${selectedId}`} eyebrow={data.essays[0]?.seasonLabel ? `${data.essays[0].seasonLabel} 논술` : 'ESSAY'} title="논술 안내" subtitle="시험 시간·입실 마감·고사장 길찾기">
    {(demo || sourceNotice) && <View style={[st.card, demo && st.demoNotice]} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={[s.bodyStrong, demo && { color: t.tone.amber.fg }]}>{demo ? '예시 정보 안내' : '데이터 출처 안내'}</Text>
      <Body>{demo ? `${sourceNotice ?? '예시 정보를 표시합니다.'} 실제 시험 일정·고사장·준비물은 학교 공식 공지를 확인해 주세요.` : sourceNotice}</Body>
      {sourceNotice && onReload && <View style={st.back}>
        <Button compact secondary disabled={reloading} title={reloading ? '불러오는 중…' : '다시 불러오기'} onPress={onReload} />
      </View>}
    </View>}
    {selected ? <EssayDetail key={scope} exam={selected} demo={demo} travel={travel} checked={checks[scope] ?? EMPTY_CHECKS} onToggle={toggle} onBack={() => setSelectedId(null)} /> : <>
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

function EssayDetail({ exam, demo, travel, checked, onToggle, onBack }: {
  exam: EssaySession; demo: boolean; travel: number | null;
  checked: readonly string[]; onToggle: (id: string) => void; onBack: () => void;
}) {
  const schedule = checkInSchedule(exam.examDate, exam.checkInBy, travel);
  const hasSchedule = typeof schedule !== 'string';
  const entries = hasSchedule ? [
    ...(schedule.departure ? [{ id: `depart:${schedule.departure}`, time: schedule.departure, label: '출발하기 (권장 시각)' }] : []),
    { id: `arrival:${schedule.arrival}`, time: schedule.arrival, label: '고사장 건물 도착 (마감 30분 전)' },
    { id: `room:${schedule.room}`, time: schedule.room, label: '고사실·준비물 확인 (마감 10분 전)' },
  ] : [];
  return <>
    <Button tone="ghost" title="시험 목록으로" onPress={onBack} />
    <Hero eyebrow={`${exam.trackLabel} · ${shortDate(exam.examDate)}`} title={`${exam.buildingCode ?? '고사장 미정'} ${exam.roomLabel ?? ''}`.trim()} subtitle={exam.destinationNodeId ? '지도에서 고사장 문 앞까지 안내합니다.' : '길찾기를 누르면 고사장 이름으로 목적지 검색이 열립니다.'}>
      <HeroStats>
        <HeroStat value={`${exam.startsAt}–${exam.endsAt}`} label="시험 시간" />
        <HeroStat value={exam.checkInBy ?? '공지 확인'} label="입실 마감" />
      </HeroStats>
    </Hero>
    <View style={st.deadline}><Text style={st.deadlineIcon}>⏰</Text><Text style={st.deadlineText}>입실 마감 {exam.checkInBy ?? '시각은 공식 공지를 확인해 주세요'}{exam.checkInBy ? ' 이후에는 입실이 제한될 수 있습니다.' : ''}</Text></View>
    <Card><DestinationActions destination={essayDestination(exam, demo)} /></Card>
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
  back: { alignSelf: 'flex-start' },
  demoNotice: { backgroundColor: t.tone.amber.bg },
  row: { padding: 14, gap: 10 },
  rowHead: { flexDirection: 'row', gap: 12 },
  timeBox: { width: 72, borderRadius: 14, paddingVertical: 10, alignItems: 'center', backgroundColor: t.color.soft },
  timeStart: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: t.color.primary },
  timeEnd: { fontSize: 12, lineHeight: 16, color: t.color.muted, fontWeight: '600' },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: t.color.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  deadline: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: 18, backgroundColor: t.tone.red.bg, borderWidth: 1, borderColor: 'rgba(201, 48, 42, 0.2)' },
  deadlineIcon: { fontSize: 20 },
  redText: { color: t.tone.red.fg, fontWeight: '800' },
  deadlineText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '700', color: t.tone.red.fg },
});
