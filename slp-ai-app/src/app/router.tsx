import { createHashRouter } from 'react-router-dom';
import { RootLayout, rootLoader } from './RootLayout';
import { ErrorScreen } from '@/components/ErrorScreen';
import ProfileSelection from '@/features/profile-selection/ProfileSelection';
import ChildWorld from '@/world/ChildWorld';
import SiblingsToday from '@/features/sibling-mode/SiblingsToday';
import PracticeScreen from '@/features/missions/PracticeScreen';
import CompleteScreen from '@/features/missions/CompleteScreen';
import ParentUnlock from '@/features/parent/ParentUnlock';
import ParentDashboard from '@/features/parent/ParentDashboard';
import BaselineScreen from '@/features/baseline/BaselineScreen';
import ModelAudioManager from '@/features/parent/ModelAudioManager';
import TonightPrep from '@/features/parent/tonight/TonightPrep';
import TonightModelAudio from '@/features/parent/tonight/TonightModelAudio';
import TonightBaseline from '@/features/parent/tonight/TonightBaseline';
import Diagnostics from '@/features/parent/Diagnostics';
import RecordingsReview from '@/features/parent/RecordingsReview';
import ContentEditor from '@/features/parent/ContentEditor';
import ClinicianArea from '@/features/parent/clinician/ClinicianArea';
import ClinicianReport from '@/features/parent/clinician/ClinicianReport';
import ClinicianReview from '@/features/parent/clinician/ClinicianReview';
import ExportScreen from '@/features/parent/ExportScreen';
import { ParentGate } from '@/features/parent/ParentGate';
import { ClinicianGate } from '@/features/parent/ClinicianGate';
import { Navigate } from 'react-router-dom';
import TongueLab from '@/avatar/tongue/TongueLab';
import VoiceApproval from '@/features/parent/VoiceApproval';
import Calibration from '@/features/parent/Calibration';
import PrivacySettings from '@/features/parent/PrivacySettings';

export const router = createHashRouter([
  {
    element: <RootLayout />,
    loader: rootLoader,
    errorElement: <ErrorScreen />,
    children: [
      { path: '/', element: <ProfileSelection /> },
      { path: '/lavi/today', element: <ChildWorld childId="lavi" /> },
      { path: '/niv/today', element: <ChildWorld childId="niv" /> },
      { path: '/siblings/today', element: <SiblingsToday /> },
      { path: '/practice/:childId/:missionId', element: <PracticeScreen /> },
      { path: '/complete/:childId/:sessionId', element: <CompleteScreen /> },
      { path: '/parent/unlock', element: <ParentUnlock /> },
      { path: '/clinician/unlock', element: <ParentUnlock area="clinician" /> },
      {
        element: <ClinicianGate />,
        children: [
          { path: '/clinician', element: <ClinicianArea /> },
          { path: '/clinician/report/:childId', element: <ClinicianReport /> },
          { path: '/clinician/review', element: <ClinicianReview /> },
          { path: '/clinician/calibration', element: <Calibration back="/clinician" /> },
        ],
      },
      // old links
      { path: '/parent/clinician', element: <Navigate to="/clinician" replace /> },
      ...(import.meta.env.DEV ? [{ path: '/lab/tongue', element: <TongueLab /> }] : []),
      {
        element: <ParentGate />,
        children: [
          { path: '/parent', element: <ParentDashboard /> },
          { path: '/parent/tonight', element: <TonightPrep /> },
          { path: '/parent/tonight/model', element: <TonightModelAudio /> },
          { path: '/parent/tonight/baseline', element: <TonightBaseline /> },
          { path: '/parent/diagnostics', element: <Diagnostics /> },
          { path: '/parent/recordings', element: <RecordingsReview /> },
          { path: '/parent/baseline/:childId', element: <BaselineScreen /> },
          { path: '/parent/model-audio', element: <ModelAudioManager /> },
          { path: '/parent/content', element: <ContentEditor /> },
          { path: '/parent/export', element: <ExportScreen /> },
          { path: '/parent/voice', element: <VoiceApproval /> },
          { path: '/parent/calibration', element: <Calibration /> },
          { path: '/parent/privacy', element: <PrivacySettings /> },
        ],
      },
    ],
  },
], {
  future: {
    v7_relativeSplatPath: true,
  },
});
