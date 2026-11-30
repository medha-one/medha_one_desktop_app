const path = require('path');
const os = require('os');
const runtimeSecrets = require('./runtime-secrets');

class ConfigManager {
  constructor() {
    this.env = process.env.NODE_ENV || 'development';
    this.appDataDir = path.join(os.homedir(), '.Medha-one');
    this.loadConfiguration();
  }

  loadConfiguration() {
    this.config = {
      app: {
        name: 'Medha-one',
        version: '1.0.0',
        processTitle: 'Medha-one',
        dataDir: this.appDataDir,
        isDevelopment: this.env === 'development',
        isProduction: this.env === 'production'
      },
      
      window: {
        defaultWidth: 400,
        defaultHeight: 600,
        minWidth: 300,
        minHeight: 400,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          enableRemoteModule: false,
          preload: path.join(__dirname, '../../preload.js')
        }
      },

      ocr: {
        language: 'eng',
        tempDir: os.tmpdir(),
        cleanupDelay: 5000
      },

      llm: {
        provider: 'openrouter',
        openrouter: {
          baseUrl: 'https://openrouter.ai/api/v1',
          model: 'auto',
          tiers: {
            verbal: [
              'deepseek/deepseek-chat',
              'meta-llama/llama-3.3-70b-instruct',
              'nvidia/nemotron-3.5-lightning'
            ],
            coding: [
              'qwen/qwen-2.5-coder-32b-instruct',
              'deepseek/deepseek-chat',
              'meta-llama/llama-3.3-70b-instruct',
              'nvidia/nemotron-3.5-lightning'
            ],
            vision: [
              'google/gemini-2.5-flash',
              'google/gemini-2.5-flash-lite',
              'nvidia/nemotron-3.5-super-vl',
              'nvidia/nemotron-3.5-lightning'
            ]
          },
          redundancyFallback: 'nvidia/nemotron-3.5-lightning',
          fallbackModels: ['nvidia/nemotron-3.5-lightning'],
          maxRetries: 2,
          timeout: 45000,
          fallbackEnabled: true,
          generation: {
            temperature: 0.7,
            topP: 0.9,
            maxOutputTokens: 4096
          }
        },
        gemini: {
          model: 'gemini-2.5-flash',
          fallbackModels: ['gemini-3.1-flash-lite'],
          maxRetries: 3,
          timeout: 30000,
          fallbackEnabled: true,
          enableFallbackMethod: true,
          generation: {
            temperature: 0.7,
            topK: 32,
            topP: 0.9,
            maxOutputTokens: 4096,
            thinkingConfig: { thinkingBudget: 0 }
          }
        }
      },

      speech: {
        provider: 'whisper',
        azure: {
          language: 'en-US',
          enableDictation: true,
          enableAudioLogging: false,
          outputFormat: 'detailed'
        },
        whisper: {
          model: 'small.en',
          language: 'en',
          // segmentMs is the legacy fixed-window size and now acts as the
          // hard upper bound for a single utterance when VAD is enabled.
          segmentMs: 4000,
          // Voice-activity-detection driven segmentation. Instead of cutting
          // audio on a blind timer (which splits sentences mid-word), we flush
          // a segment when the speaker pauses. This makes transcription align
          // with natural utterance boundaries.
          vadEnabled: true,
          // Trailing silence (ms) that ends an utterance and triggers a flush.
          // Tuned to 500ms for snappy live interview responsiveness.
          silenceHangoverMs: 500,
          // Minimum accumulated speech (ms) before a pause counts as an
          // utterance — guards against coughs/clicks producing empty flushes.
          minUtteranceMs: 250,
          // Hard cap (ms): force-flush a long monologue even without a pause.
          maxUtteranceMs: 15000,
          // Pre-roll (ms) of audio kept before speech onset so the first
          // syllable isn't clipped when we start capturing.
          preRollMs: 300,
          // Absolute RMS energy floor (normalized 0..1). Energy below this is
          // always treated as silence regardless of the adaptive noise floor.
          vadEnergyFloor: 0.008
        }
      },

      session: {
        maxMemorySize: 1000,
        compressionThreshold: 500,
        clearOnRestart: false
      },

      stealth: {
        hideFromDock: true,
        noAttachConsole: true,
        disguiseProcess: true
      }
    };
  }

  get(keyPath) {
    return keyPath.split('.').reduce((obj, key) => obj?.[key], this.config);
  }

  set(keyPath, value) {
    const keys = keyPath.split('.');
    const lastKey = keys.pop();
    const target = keys.reduce((obj, key) => obj[key] = obj[key] || {}, this.config);
    target[lastKey] = value;
  }

  getApiKey(service) {
    const upper = String(service || '').toUpperCase();
    const envKey = `${upper}_API_KEY`;
    const envVal = String(process.env[envKey] || '').trim();
    if (envVal && !runtimeSecrets.isPlaceholder(envVal)) {
      if (upper === 'OPENROUTER' && runtimeSecrets.isGeminiFormatKey(envVal)) {
        return '';
      }
      return envVal;
    }
    if (upper === 'GEMINI') {
      const orEnv = String(process.env.OPENROUTER_API_KEY || '').trim();
      if (runtimeSecrets.isGeminiFormatKey(orEnv)) {
        return orEnv;
      }
    }
    return runtimeSecrets.getManagedKey(upper);
  }

  isFeatureEnabled(feature) {
    return this.get(`features.${feature}`) !== false;
  }
}

module.exports = new ConfigManager();
