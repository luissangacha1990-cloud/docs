import React from 'react';
import {Composition} from 'remotion';
import {HierbasShort, TOTAL} from './Video';
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="HierbasShort" component={HierbasShort} durationInFrames={TOTAL} fps={30} width={1080} height={1920} />
    <Composition id="HierbasHorizontal" component={HierbasShort} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
  </>
);
