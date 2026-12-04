import { useState } from 'react';
import Constants from 'expo-constants';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Caption, Card, Heading, IconBubble, Notice, SectionHeader } from '../../ui/kit.tsx';
import { theme as t, type Tone } from '../../ui/theme.ts';
import licenses from './licenses.json';
export const PRIVACY_URL = 'https://stew0927-kr.github.io/campo-legal/privacy.html';
export const TERMS_URL = 'https://stew0927-kr.github.io/campo-legal/terms.html';
export const CONTACT_EMAIL = 'campo@gmail.com';
const LINKS = [
  { name: 'Expo · MIT', url: 'https://github.com/expo/expo' },
  { name: 'React · MIT', url: 'https://github.com/facebook/react' },
  { name: 'React Native · MIT', url: 'https://github.com/facebook/react-native' },
  { name: 'MapLibre React Native · MIT', url: 'https://github.com/maplibre/maplibre-react-native' },
  { name: 'OpenStreetMap · ODbL·저작자 표시', url: 'https://www.openstreetmap.org/copyright' },
];
const iconSize = 32;
const iconInset = t.space.md + iconSize + t.space.sm;

/**
 * One settings row: leading glyph, title, optional value, chevron. The pressable's only child is the title text so the
 * row reads as its title to screen readers; the glyph and chevron are decorations laid over the row's padding.
 */
function SettingRow({ title, glyph, tone = 'navy', first = false, external = false, expanded, onPress }: {
  title: string; glyph?: string; tone?: Tone; first?: boolean; external?: boolean; expanded?: boolean; onPress: () => void;
}) {
  const indicator = external ? '↗' : expanded === undefined ? '›' : expanded ? '⌃' : '⌄';
  return <View style={st.row}>
    {!first && <View pointerEvents="none" style={st.divider} />}
    <Pressable accessibilityRole="button" accessibilityLabel={external ? `${title} · 외부 링크 열기` : title} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} style={({ pressed }) => [st.press, glyph && st.pressWithIcon, pressed && st.pressed]}>
      <Text style={st.title}>{title}</Text>
    </Pressable>
    {glyph && <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={st.lead}><IconBubble glyph={glyph} tone={tone} size={iconSize} /></View>}
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={st.trail}><Text style={st.chevron}>{indicator}</Text></View>
  </View>;
}

export function AppInfoScreen({ contentMode = 'demo' }: { contentMode?: 'demo' | 'live' }) {
  const [message, setMessage] = useState<string | null>(null);
  const [showLicenses, setShowLicenses] = useState(false);
  async function open(url: string) { try { await Linking.openURL(url); } catch { setMessage('링크를 열지 못했습니다. 인터넷 연결과 브라우저를 확인해 주세요.'); } }
  return <View style={st.sections}>
    <View style={st.section}>
      <SectionHeader title="앱 정보" caption={`CAMPO 버전 ${Constants.expoConfig?.version ?? '확인 대기 중'}`} />
      <Card style={st.card}>
        <Body strong>한양대학교 서울캠퍼스 보행 길안내 앱입니다.</Body>
        <Body>{contentMode === 'live' ? '콘텐츠는 서버 공개 데이터입니다. ' : ''}논술·축제·학교행사 일정과 장소는 변경될 수 있으니 학교 공식 공지에서 확인해 주세요.</Body>
      </Card>
      <Card style={st.group}>
        <SettingRow first title="개인정보 처리방침" glyph="🔒" tone="blue" onPress={() => void open(PRIVACY_URL)} />
        <SettingRow title="이용약관" glyph="📄" onPress={() => void open(TERMS_URL)} />
        <SettingRow title="문의처" glyph="✉️" tone="green" onPress={() => void open(`mailto:${CONTACT_EMAIL}`)} />
        <View style={st.contact}><Caption>{CONTACT_EMAIL}</Caption></View>
      </Card>
    </View>

    <View style={st.section}>
      <SectionHeader title="오픈소스·지도 출처" />
      <Card style={st.card}>
        <Heading>지도 출처</Heading>
        <Body>지도 배경 © OpenStreetMap 기여자</Body>
        <Body>캠퍼스 데이터는 CAMPO 팀이 현장에서 조사했습니다.</Body>
      </Card>
      <Card style={st.group}>
        {LINKS.map((link, index) => <SettingRow key={link.url} first={index === 0} title={link.name} external onPress={() => void open(link.url)} />)}
        <SettingRow title={showLicenses ? '라이선스 전문 접기' : '주요 사용 패키지 라이선스 전문 보기'} expanded={showLicenses} onPress={() => setShowLicenses((old) => !old)} />
      </Card>
      {message && <Notice>{message}</Notice>}
      {showLicenses && <View style={st.licenseList}>
        {licenses.map((item) => <Card key={item.name} style={st.card}>
          <View style={st.licenseHeading}>
            <Heading>{item.name}</Heading>
            <Caption>버전 {item.version}</Caption>
          </View>
          <Text selectable style={st.licenseText}>{item.text}</Text>
        </Card>)}
      </View>}
    </View>
  </View>;
}

const st = StyleSheet.create({
  sections: { gap: t.space.md },
  section: { gap: t.space.sm },
  card: { padding: t.space.md, gap: t.space.sm },
  group: { padding: 0, gap: 0, overflow: 'hidden' },
  row: { position: 'relative', justifyContent: 'center' },
  divider: { position: 'absolute', top: 0, left: t.space.md, right: t.space.md, height: 1, backgroundColor: t.color.divider, zIndex: 1 },
  press: { minHeight: 56, justifyContent: 'center', paddingLeft: t.space.md, paddingRight: t.space.lg * 2, paddingVertical: t.space.sm },
  pressWithIcon: { paddingLeft: iconInset },
  pressed: { backgroundColor: t.glass.track },
  title: { fontSize: t.type.body, lineHeight: 22, fontWeight: '600', color: t.color.text },
  lead: { position: 'absolute', left: t.space.md },
  trail: { position: 'absolute', right: t.space.md },
  chevron: { fontSize: t.type.heading, color: t.color.muted },
  contact: { paddingLeft: iconInset, paddingRight: t.space.md, paddingBottom: t.space.md },
  licenseList: { gap: t.space.md },
  licenseHeading: { gap: t.space.xs, paddingBottom: t.space.sm, borderBottomWidth: 1, borderColor: t.color.divider },
  licenseText: { fontSize: t.type.small, lineHeight: 21, color: t.color.text },
});
