// Re-export the native module. On web, it will be resolved to WavfwdAudioModule.web.ts
// and on native platforms to WavfwdAudioModule.ts
export { default } from './src/WavfwdAudioModule';
export * from './src/WavfwdAudio.types';
