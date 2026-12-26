import type { ComponentType } from 'react';
import { createHashRouter, Navigate } from 'react-router-dom';
import { RootLayout, rootLoader } from './RootLayout';
import { ErrorScreen } from '@/components/ErrorScreen';
import ProfileSelection from '@/features/profile-selection/ProfileSelection';
import { ParentGate } from '@/features/parent/ParentGate';
import { ClinicianGate } from '@/features/parent/ClinicianGate';

// Route-level code splitting: the home screen ships alone and every other area
// loads on first visit. All chunks are precached by the service worker, so this
// stays fully offline; react-router waits for the chunk before it navigates, so
// there is no loading flash between screens.
type Mod = { default: ComponentType<Record<string, never>> };
const page = (load: () => Promise<Mod>) => () => load().then((m) => ({ Component: m.default }));

export const router = createHashRouter([
  {
    element: <RootLayout />,
    loader: rootLoader,
    errorElement: <ErrorScreen />,
    children: [
      { path: '/', element: <ProfileSelection /> },
      {
        path: '/lavi/today',
        lazy: () => import('@/world/ChildWorld').then((m) => ({ element: <m.default childId="lavi" /> })),
      },
      {
        path: '/niv/today',
        lazy: () => import('@/world/ChildWorld').then((m) => ({ element: <m.default childId="niv" /> })),
      },
      {
        path: '/lavi/album',
        lazy: () => import('@/features/album/AlbumScreen').then((m) => ({ element: <m.default childId="lavi" /> })),
      },
      {
        path: '/niv/album',
        lazy: () => import('@/features/album/AlbumScreen').then((m) => ({ element: <m.default childId="niv" /> })),
      },
      { path: '/siblings/today', lazy: page(() => import('@/features/sibling-mode/SiblingsToday')) },
      { path: '/practice/:childId/:missionId', lazy: page(() => import('@/features/missions/PracticeScreen')) },
      { path: '/complete/:childId/:sessionId', lazy: page(() => import('@/features/missions/CompleteScreen')) },
      { path: '/parent/unlock', lazy: page(() => import('@/features/parent/ParentUnlock')) },
      {
        path: '/clinician/unlock',
        lazy: () => import('@/features/parent/ParentUnlock').then((m) => ({ element: <m.default area="clinician" /> })),
      },
      {
        element: <ClinicianGate />,
        children: [
          { path: '/clinician', lazy: page(() => import('@/features/parent/clinician/ClinicianArea')) },
          { path: '/clinician/report/:childId', lazy: page(() => import('@/features/parent/clinician/ClinicianReport')) },
          { path: '/clinician/review', lazy: page(() => import('@/features/parent/clinician/ClinicianReview')) },
          {
            path: '/clinician/calibration',
            lazy: () => import('@/features/parent/Calibration').then((m) => ({ element: <m.default back="/clinician" /> })),
          },
        ],
      },
      // old links
      { path: '/parent/clinician', element: <Navigate to="/clinician" replace /> },
      ...(import.meta.env.DEV ? [{ path: '/lab/tongue', lazy: page(() => import('@/avatar/tongue/TongueLab')) }] : []),
      {
        element: <ParentGate />,
        children: [
          { path: '/parent', lazy: page(() => import('@/features/parent/ParentDashboard')) },
          { path: '/parent/tonight', lazy: page(() => import('@/features/parent/tonight/TonightPrep')) },
          { path: '/parent/tonight/model', lazy: page(() => import('@/features/parent/tonight/TonightModelAudio')) },
          { path: '/parent/tonight/baseline', lazy: page(() => import('@/features/parent/tonight/TonightBaseline')) },
          { path: '/parent/diagnostics', lazy: page(() => import('@/features/parent/Diagnostics')) },
          { path: '/parent/recordings', lazy: page(() => import('@/features/parent/RecordingsReview')) },
          { path: '/parent/baseline/:childId', lazy: page(() => import('@/features/baseline/BaselineScreen')) },
          { path: '/parent/model-audio', lazy: page(() => import('@/features/parent/ModelAudioManager')) },
          { path: '/parent/content', lazy: page(() => import('@/features/parent/ContentEditor')) },
          { path: '/parent/export', lazy: page(() => import('@/features/parent/ExportScreen')) },
          { path: '/parent/voice', lazy: page(() => import('@/features/parent/VoiceApproval')) },
          { path: '/parent/calibration', lazy: page(() => import('@/features/parent/Calibration')) },
          { path: '/parent/privacy', lazy: page(() => import('@/features/parent/PrivacySettings')) },
        ],
      },
    ],
  },
], {
  future: {
    v7_relativeSplatPath: true,
  },
});
