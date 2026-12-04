import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../ui/kit.tsx';
import { theme as t } from '../../ui/theme.ts';
import type { AppContentState } from './useAppContent.ts';

export interface SourceProps { sourceMode?: AppContentState['mode']; sourceNotice?: string | null; onReload?: (() => void) | undefined; reloading?: boolean }

export function SourceNotice({ sourceMode = 'demo', sourceNotice, onReload, reloading = false, demoText, showDemoDetail = true }: SourceProps & { demoText: string; showDemoDetail?: boolean }) {
  const demo = sourceMode === 'demo';
  const text = demo ? demoText : sourceNotice;
  const detail = demo && showDemoDetail && sourceNotice !== text ? sourceNotice : null;
  if (!text && !detail) return null;

  return <View style={[st.banner, demo && st.demo]}>
    <View style={st.copy} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={[st.title, demo && st.demoTitle]}>{demo ? '예시 정보 안내' : '데이터 출처 안내'}</Text>
      {text ? <Text style={st.body}>{text}</Text> : null}
      {detail ? <Text style={[st.body, st.detail]}>{detail}</Text> : null}
    </View>
    {(demo || sourceNotice) && onReload && <Button compact secondary disabled={reloading}
      title={reloading ? '불러오는 중…' : '다시 불러오기'} onPress={onReload} />}
  </View>;
}

const st = StyleSheet.create({
  banner: { padding: t.space.md, gap: t.space.sm, borderRadius: t.radii.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.sunken },
  demo: { backgroundColor: t.tone.amber.bg },
  copy: { gap: t.space.xs },
  title: { fontSize: t.type.body, lineHeight: 22, fontWeight: '800', color: t.color.text },
  demoTitle: { color: t.tone.amber.fg },
  body: { fontSize: t.type.small, lineHeight: 20, color: t.color.text },
  detail: { color: t.color.muted },
});
