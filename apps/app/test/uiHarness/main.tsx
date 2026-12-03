// Test-only DOM adapter. This is not a deployed web app or a native preview.
import { createRoot } from 'react-dom/client';
import App from '../../App.tsx';
import { EssayEstimateFixture } from './essayEstimate.tsx';
const estimateFixture = new URLSearchParams(location.search).has('essay-estimate');
createRoot(document.getElementById('root')!).render(estimateFixture ? <EssayEstimateFixture /> : <App />);
