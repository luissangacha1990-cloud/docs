import React from 'react';
import {Composition, Still} from 'remotion';
import {FPS, Miniatura, SaludIntestinal, TOTAL} from './Video';
import {HabitShort, SHORT_IDS, shortFrames} from './Shorts';
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="SaludIntestinal" component={SaludIntestinal} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Still id="Miniatura" component={Miniatura} width={1280} height={720} />
    {SHORT_IDS.map((id) => (
      <Composition key={id} id={`Short-${id}`} component={HabitShort} defaultProps={{id}} durationInFrames={shortFrames(id)} fps={FPS} width={1080} height={1920} />
    ))}
  </>
);
