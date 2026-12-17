import React from 'react';
import {Composition, Still} from 'remotion';
import {FPS, Miniatura, SaludIntestinal, TOTAL} from './Video';
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="SaludIntestinal" component={SaludIntestinal} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Still id="Miniatura" component={Miniatura} width={1280} height={720} />
  </>
);
