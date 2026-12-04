import type { Destination } from '../../state/model.ts';
import type { EssaySession, FestivalStall, SchoolEvent, FestivalPerformance } from './types.ts';
export function essayDestination(row: EssaySession, demo = true): Destination {
  return { key: `essay:${row.id}`, name: `${row.buildingCode ?? '고사장'} ${row.roomLabel ?? ''}`.trim(), searchTerm: [row.buildingCode, row.roomLabel].filter(Boolean).join(' ') || row.trackLabel, nodeId: row.destinationNodeId, kind: 'essay', demo };
}
/** 축제 탭의 부스. 일반 지도가 아니라 축제 전용 지도(hanyang-seoul-festival) 위의 지점이다. */
export function stallDestination(row: FestivalStall, demo = true): Destination {
  return { key: `stall:${row.id}`, name: row.name, searchTerm: row.buildingCode ?? row.name, nodeId: row.nodeId, kind: 'stall', demo, campus: 'festival' };
}
export function eventDestination(row: SchoolEvent, demo = true): Destination {
  return { key: `event:${row.id}`, name: row.title, searchTerm: row.placeLabel?.trim() || row.buildingCode?.trim() || row.title, nodeId: row.nodeId, kind: 'event', demo };
}
/** 축제 탭의 메인 무대. 부스와 마찬가지로 축제 전용 지도 위의 지점이다. */
export function stageDestination(row: FestivalPerformance, demo = true): Destination {
  return { key: `stage:${row.id}`, name: row.stageLabel ?? row.artist, searchTerm: row.stageLabel ?? row.artist, nodeId: row.nodeId, kind: 'stage', demo, campus: 'festival' };
}
