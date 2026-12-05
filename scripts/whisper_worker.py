import gc
import json
import os
import sys
import traceback
import wave

import numpy as np

try:
    from faster_whisper import WhisperModel
    import ctranslate2
    HAS_FASTER_WHISPER = True
except ImportError:
    WhisperModel = None
    ctranslate2 = None
    HAS_FASTER_WHISPER = False

try:
    import torch
except ImportError:
    torch = None

try:
    import whisper as openai_whisper
    HAS_OPENAI_WHISPER = True
except ImportError:
    openai_whisper = None
    HAS_OPENAI_WHISPER = False


TARGET_SAMPLE_RATE = 16000

model = None
model_backend = None
model_name = None
model_dir = None
model_device = None
model_compute_type = None


def send(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def cuda_is_available():
    if HAS_FASTER_WHISPER and ctranslate2 is not None:
        try:
            return ctranslate2.get_cuda_device_count() > 0
        except Exception:
            pass
    if torch is not None:
        try:
            return bool(torch.cuda.is_available())
        except Exception:
            pass
    return False


def get_gpu_name():
    if torch is not None:
        try:
            if torch.cuda.is_available():
                return torch.cuda.get_device_name(0)
        except Exception:
            pass
    return 'CUDA GPU' if cuda_is_available() else None


def unload_model():
    global model, model_backend, model_name, model_dir, model_device, model_compute_type
    model = None
    model_backend = None
    model_name = None
    model_dir = None
    model_device = None
    model_compute_type = None
    gc.collect()
    if torch is not None:
        try:
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass


def resolve_compute_type(device, requested_compute_type):
    if requested_compute_type and requested_compute_type != 'auto':
        return requested_compute_type
    return 'int8_float16' if device == 'cuda' else 'int8'


def ensure_model(request):
    global model, model_backend, model_name, model_dir, model_device, model_compute_type
    requested_name = request.get('model') or 'small.en'
    requested_dir = request.get('model_dir') or None
    requested_device = request.get('device') or 'auto'
    requested_compute = request.get('compute_type') or 'auto'

    has_cuda = cuda_is_available()
    if requested_device == 'auto':
        requested_device = 'cuda' if has_cuda else 'cpu'

    if requested_device == 'cuda' and not has_cuda:
        raise RuntimeError(
            'CUDA was requested but no CUDA device/runtime is available'
        )

    if HAS_FASTER_WHISPER:
        backend = 'faster-whisper'
        compute_type = resolve_compute_type(requested_device, requested_compute)
    elif HAS_OPENAI_WHISPER:
        backend = 'openai-whisper'
        compute_type = 'fp16' if requested_device == 'cuda' else 'fp32'
    else:
        raise RuntimeError(
            'Neither faster-whisper nor openai-whisper is installed in this Python environment'
        )

    if (
        model is None
        or model_backend != backend
        or model_name != requested_name
        or model_dir != requested_dir
        or model_device != requested_device
        or model_compute_type != compute_type
    ):
        unload_model()
        if backend == 'faster-whisper':
            try:
                try:
                    model = WhisperModel(
                        requested_name,
                        device=requested_device,
                        compute_type=compute_type,
                        download_root=requested_dir,
                        local_files_only=True,
                        cpu_threads=max(1, min(8, os.cpu_count() or 4)),
                    )
                except Exception:
                    model = WhisperModel(
                        requested_name,
                        device=requested_device,
                        compute_type=compute_type,
                        download_root=requested_dir,
                        cpu_threads=max(1, min(8, os.cpu_count() or 4)),
                    )
            except Exception as err:
                # Fallback to float32/int8 if int8_float16 isn't supported on an older GPU
                if requested_device == 'cuda' and compute_type == 'int8_float16':
                    compute_type = 'float16'
                    model = WhisperModel(
                        requested_name,
                        device=requested_device,
                        compute_type=compute_type,
                        download_root=requested_dir,
                    )
                else:
                    raise err
        else:
            model = openai_whisper.load_model(
                requested_name,
                device=requested_device,
                download_root=requested_dir,
            )
        model_backend = backend
        model_name = requested_name
        model_dir = requested_dir
        model_device = requested_device
        model_compute_type = compute_type

    return model, backend, requested_device, compute_type


def load_audio_input(audio_path):
    """Read the app's PCM WAV directly as 16kHz float32 so ffmpeg is not required."""
    if not audio_path or not os.path.isfile(audio_path):
        raise FileNotFoundError(f'Audio file not found: {audio_path}')
    if os.path.getsize(audio_path) == 0:
        raise ValueError(f'Audio file is empty: {audio_path}')

    if not str(audio_path).lower().endswith('.wav'):
        return audio_path

    try:
        with wave.open(audio_path, 'rb') as wav_file:
            channels = wav_file.getnchannels()
            sample_width = wav_file.getsampwidth()
            sample_rate = wav_file.getframerate()
            nframes = wav_file.getnframes()
            if nframes == 0:
                return np.zeros((0,), dtype=np.float32)
            frames = wav_file.readframes(nframes)

        if sample_width != 2:
            return audio_path

        samples = np.frombuffer(frames, dtype='<i2').astype(np.float32)
        if channels > 1:
            samples = samples.reshape(-1, channels).mean(axis=1)
        samples /= 32768.0

        if sample_rate != TARGET_SAMPLE_RATE and samples.size:
            output_size = max(1, round(samples.size * TARGET_SAMPLE_RATE / sample_rate))
            source_positions = np.arange(samples.size, dtype=np.float64)
            target_positions = np.linspace(0, samples.size - 1, output_size)
            samples = np.interp(target_positions, source_positions, samples).astype(np.float32)

        return samples
    except (OSError, EOFError, wave.Error, ValueError):
        return audio_path


def transcribe(request):
    loaded_model, backend, device, compute_type = ensure_model(request)
    language = request.get('language') or None
    if language in ('auto', 'detect'):
        language = None

    audio_input = load_audio_input(request['audio_path'])
    if isinstance(audio_input, np.ndarray) and audio_input.size == 0:
        return {
            'id': request.get('id'),
            'ok': True,
            'text': '',
            'backend': backend,
            'model': model_name,
            'device': device,
            'compute_type': compute_type,
            'language': language,
        }

    if backend == 'faster-whisper':
        # English-only models (*.en) ignore/forbid non-English languages
        if model_name and model_name.endswith('.en'):
            language = 'en'
        beam_size = int(request.get('beam_size') or 1)
        vad_filter = request.get('vad_filter', True)
        segments, info = loaded_model.transcribe(
            audio_input,
            language=language,
            task='transcribe',
            beam_size=beam_size,
            best_of=1,
            temperature=0.0,
            condition_on_previous_text=False,
            without_timestamps=True,
            vad_filter=bool(vad_filter),
            vad_parameters={
                'min_silence_duration_ms': 350,
                'speech_pad_ms': 180,
            },
        )
        text = ' '.join((seg.text or '').strip() for seg in segments).strip()
        detected_language = getattr(info, 'language', None) or language
    else:
        result = loaded_model.transcribe(
            audio_input,
            language=language,
            task='transcribe',
            fp16=device == 'cuda',
            verbose=None,
            temperature=0,
            condition_on_previous_text=False,
        )
        text = (result.get('text') or '').strip()
        detected_language = result.get('language')

    return {
        'text': text,
        'language': detected_language,
        'device': device,
        'compute_type': compute_type,
        'backend': backend,
        'model': model_name,
        'cuda_available': cuda_is_available(),
        'gpu': get_gpu_name(),
    }


send({
    'event': 'ready',
    'pid': os.getpid(),
    'backend': 'faster-whisper' if HAS_FASTER_WHISPER else ('openai-whisper' if HAS_OPENAI_WHISPER else 'none'),
    'torch': torch.__version__ if torch is not None else None,
    'cuda_available': cuda_is_available(),
    'torch_cuda': getattr(torch.version, 'cuda', None) if torch is not None else None,
    'gpu': get_gpu_name(),
})

for raw_line in sys.stdin:
    raw_line = raw_line.strip()
    if not raw_line:
        continue

    request_id = None
    try:
        request = json.loads(raw_line)
        request_id = request.get('id')
        action = request.get('action')

        if action == 'transcribe':
            send({'id': request_id, 'ok': True, **transcribe(request)})
        elif action == 'warmup':
            _, backend, device, compute_type = ensure_model(request)
            send({
                'id': request_id,
                'ok': True,
                'warmed': True,
                'backend': backend,
                'device': device,
                'compute_type': compute_type,
                'model': model_name,
                'cuda_available': cuda_is_available(),
                'gpu': get_gpu_name(),
            })
        elif action == 'unload':
            unload_model()
            send({'id': request_id, 'ok': True, 'unloaded': True})
        elif action == 'shutdown':
            unload_model()
            send({'id': request_id, 'ok': True, 'shutdown': True})
            break
        else:
            raise ValueError(f'Unsupported worker action: {action}')
    except Exception as error:
        send({
            'id': request_id,
            'ok': False,
            'error': str(error),
            'traceback': traceback.format_exc(),
        })
