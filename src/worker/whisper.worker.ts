/// <reference lib="webworker" />
/**
 * Speech-to-text on the phone. Runs Whisper (base, English) with transformers.js in a Web Worker:
 * WebGPU when available, WebAssembly otherwise. The model is downloaded once and cached for offline use.
 * Output is returned exactly as the model produces it.
 */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

declare const self: DedicatedWorkerGlobalScope;

const MODEL = 'onnx-community/whisper-base.en';

// Load the ONNX runtime files from this app instead of a CDN. They are cached after first use.
const onnxWasm = (env.backends.onnx as { wasm?: { wasmPaths?: { mjs?: string; wasm?: string } | string } }).wasm;
const ortBase = new URL('./ort/', self.location.href).href;
if (onnxWasm && onnxWasm.wasmPaths && typeof onnxWasm.wasmPaths === 'object') {
  const p = onnxWasm.wasmPaths;
  if (p.mjs) p.mjs = ortBase + p.mjs.split('/').pop();
  if (p.wasm) p.wasm = ortBase + p.wasm.split('/').pop();
}
env.allowLocalModels = false;

type InMsg = { type: 'load' } | { type: 'transcribe'; id: string; audio: Float32Array };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let device: 'webgpu' | 'wasm' = 'wasm';
const fileProgress = new Map<string, { loaded: number; total: number }>();

function onProgress(data: { status: string; file?: string; loaded?: number; total?: number }) {
  if (data.status === 'progress' && data.file && data.total) {
    fileProgress.set(data.file, { loaded: data.loaded ?? 0, total: data.total });
    let loaded = 0;
    let total = 0;
    for (const f of fileProgress.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    self.postMessage({ type: 'progress', loaded, total });
  }
}

async function hasWebGPU(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function create(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (await hasWebGPU()) {
    try {
      const p = (await pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu',
        dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' },
        progress_callback: onProgress,
      })) as AutomaticSpeechRecognitionPipeline;
      device = 'webgpu';
      return p;
    } catch (err) {
      console.warn('WebGPU unavailable for Whisper, using WebAssembly', err);
      fileProgress.clear();
    }
  }
  const p = (await pipeline('automatic-speech-recognition', MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: onProgress,
  })) as AutomaticSpeechRecognitionPipeline;
  device = 'wasm';
  return p;
}

function load() {
  if (!asr) {
    asr = create();
    asr.then(
      () => self.postMessage({ type: 'ready', device }),
      (err) => {
        asr = null;
        self.postMessage({ type: 'loadError', message: String(err?.message ?? err) });
      },
    );
  }
  return asr;
}

self.onmessage = async (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    void load();
    return;
  }
  if (msg.type === 'transcribe') {
    try {
      const p = await load();
      const out = (await p(msg.audio, { chunk_length_s: 30, stride_length_s: 5 })) as { text: string } | { text: string }[];
      const text = Array.isArray(out) ? out.map((o) => o.text).join('') : out.text;
      self.postMessage({ type: 'result', id: msg.id, text });
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: String((err as Error)?.message ?? err) });
    }
  }
};
