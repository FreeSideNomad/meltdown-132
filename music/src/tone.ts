// Tone's index creates an AudioContext as soon as it is imported (its deprecated Transport and Destination exports).
// The soundtrack must not touch audio before the player asks for it, so the classes come straight from their own files.
import './quiet';
import 'tone/build/esm/core/clock/Transport.js';
import 'tone/build/esm/core/context/Destination.js';
export { setContext } from 'tone/build/esm/core/Global.js';
export { Context } from 'tone/build/esm/core/context/Context.js';
export { ToneAudioBuffer } from 'tone/build/esm/core/context/ToneAudioBuffer.js';
export { Gain } from 'tone/build/esm/core/context/Gain.js';
export { Panner } from 'tone/build/esm/component/channel/Panner.js';
export { Compressor } from 'tone/build/esm/component/dynamics/Compressor.js';
export { Limiter } from 'tone/build/esm/component/dynamics/Limiter.js';
export { BiquadFilter } from 'tone/build/esm/component/filter/BiquadFilter.js';
export { Convolver } from 'tone/build/esm/component/filter/Convolver.js';
export { FeedbackDelay } from 'tone/build/esm/effect/FeedbackDelay.js';
export { MembraneSynth } from 'tone/build/esm/instrument/MembraneSynth.js';
export { WaveShaper } from 'tone/build/esm/signal/WaveShaper.js';
export { Noise } from 'tone/build/esm/source/Noise.js';
export { FatOscillator } from 'tone/build/esm/source/oscillator/FatOscillator.js';
export { Oscillator } from 'tone/build/esm/source/oscillator/Oscillator.js';
import './loud';
