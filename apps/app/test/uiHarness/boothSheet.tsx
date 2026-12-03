// Test-only page: the real BoothSheet for the example booth (말랑하냥) over the DOM adapter, fed exactly like MapScreen feeds it:
// the booth header from the real festival overlay file, content from the rows supabase/examples/festival_booth_mallang.sql
// leaves in the database (read as anon, test/fixtures/mallangBoothRows.json). Not a native rendering test.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { FestivalOverlay } from '@campo/core';
import { BoothSheet } from '../../src/features/festival/BoothSheet.tsx';
import { boothEntriesFromRows, boothHeader } from '../../src/features/festival/boothInfo.ts';
import { festivalOverlayFrame } from '../../src/features/festival/overlay.ts';
import { contentFromRows } from '../../src/features/content/rows.ts';
import { withBoothEntries } from '../../src/features/content/useAppContent.ts';
import overlayFile from '../../../../data/campuses/hanyang-seoul-festival/festival-overlay.json';
import rows from '../fixtures/mallangBoothRows.json';
const overlay = overlayFile as unknown as FestivalOverlay;
const BOOTH = 'booth-mallang-slime';
const content = withBoothEntries(contentFromRows({ essay_sessions: [], festivals: rows.festivals as never[], festival_days: rows.festival_days as never[], festival_performances: [], festival_stalls: [], school_events: [] }),
  boothEntriesFromRows(rows.festival_booth_entries));
const head = boothHeader(overlay, BOOTH)!;
const color = festivalOverlayFrame(overlay, null).collection.features.find((f) => f.properties.booth_id === BOOTH)?.properties.color ?? null;
function Page() {
  const [open, setOpen] = useState(true);
  return <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: 16, background: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, boxShadow: '0 -4px 16px rgba(0,0,0,.12)', display: 'flex', flexDirection: 'column' }}>
    {open ? <BoothSheet boothId={BOOTH} name={head.name} location={head.location} color={color} content={content} maxWidth={560} maxHeight={520} onClose={() => setOpen(false)} /> : <p>시트 닫힘</p>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<Page />);
