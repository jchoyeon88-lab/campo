import { EssayScreen } from '../../src/features/essay/EssayScreen.tsx';
import { DEMO_CONTENT } from '../../src/features/content/mock.ts';
import { AppStateProvider, useAppActions } from '../../src/state/AppState.tsx';
import { Button } from '../../src/ui/kit.tsx';

const data = {
  ...DEMO_CONTENT,
  essays: DEMO_CONTENT.essays.slice(0, 2).map((exam, index) => ({ ...exam, destinationNodeId: `test-venue-${index}` })),
};

function Controls() {
  const { dispatch } = useAppActions();
  return <>
    <Button title="검사: 다른 고사장 경로" onPress={() => dispatch({ type: 'estimate', campus: 'base', nodeId: 'test-venue-1', timeSec: 600 })} />
    <Button title="검사: 같은 지점의 축제 경로" onPress={() => dispatch({ type: 'estimate', campus: 'festival', nodeId: 'test-venue-0', timeSec: 600 })} />
    <Button title="검사: 10분 경로" onPress={() => dispatch({ type: 'estimate', campus: 'base', nodeId: 'test-venue-0', timeSec: 600 })} />
    <Button title="검사: 20분 경로" onPress={() => dispatch({ type: 'estimate', campus: 'base', nodeId: 'test-venue-0', timeSec: 1200 })} />
    <Button title="검사: 경로 지우기" onPress={() => dispatch({ type: 'clearEstimate' })} />
  </>;
}

export function EssayEstimateFixture() {
  return <AppStateProvider><Controls /><EssayScreen data={data} /></AppStateProvider>;
}
