import { registerWebModule, NativeModule } from 'expo';

import { WavfwdAudioModuleEvents } from './WavfwdAudio.types';

// The spike engine is iOS-only for now. The web build gets a Web Audio implementation later.
class WavfwdAudioModule extends NativeModule<WavfwdAudioModuleEvents> {}

export default registerWebModule(WavfwdAudioModule, 'WavfwdAudioModule');
