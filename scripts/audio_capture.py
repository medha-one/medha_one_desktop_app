import argparse
import collections
import json
import sys
import threading

import numpy as np
import sounddevice as sd


TARGET_RATE = 16000
CHANNELS = 1
DEFAULT_BLOCK_MS = 64


def emit_status(payload):
    sys.stderr.write(json.dumps(payload, ensure_ascii=False) + '\n')
    sys.stderr.flush()


def list_input_devices():
    devices = sd.query_devices()
    out = []
    for idx, dev in enumerate(devices):
        if dev.get('max_input_channels', 0) > 0:
            out.append({
                'index': idx,
                'name': dev.get('name'),
                'default_samplerate': dev.get('default_samplerate'),
                'max_input_channels': dev.get('max_input_channels'),
            })
    return out


def resample_to_target(samples, src_rate, dst_rate):
    if src_rate == dst_rate or samples.size == 0:
        return samples
    out_len = max(1, round(samples.size * dst_rate / src_rate))
    src_pos = np.arange(samples.size, dtype=np.float64)
    dst_pos = np.linspace(0, samples.size - 1, out_len)
    return np.interp(dst_pos, src_pos, samples).astype(np.float32)


def run_capture(device=None, block_ms=DEFAULT_BLOCK_MS):
    dev_arg = None
    if device not in (None, '', 'default'):
        try:
            dev_arg = int(device)
        except ValueError:
            dev_arg = device

    dev_info = sd.query_devices(dev_arg, 'input')
    native_rate = int(round(dev_info.get('default_samplerate') or TARGET_RATE))

    # Try 16kHz directly first; fall back to the device's native rate and resample via NumPy.
    candidate_rates = [TARGET_RATE]
    if native_rate != TARGET_RATE:
        candidate_rates.append(native_rate)

    active_rate = None
    stream_error = None
    for rate in candidate_rates:
        try:
            sd.check_input_settings(device=dev_arg, channels=CHANNELS, dtype='float32', samplerate=rate)
            active_rate = rate
            break
        except Exception as err:
            stream_error = err

    if active_rate is None:
        raise RuntimeError(f'No supported input sample rate found: {stream_error}')

    blocksize = max(256, int(round(active_rate * block_ms / 1000.0)))
    ring = collections.deque(maxlen=256)
    cond = threading.Condition()
    stop_flag = threading.Event()

    def audio_callback(indata, frames, time_info, status):
        if status:
            emit_status({'event': 'warning', 'status': str(status)})
        mono = indata[:, 0].copy() if indata.ndim > 1 else indata.copy()
        with cond:
            ring.append(mono)
            cond.notify()

    # Exit cleanly if Node closes stdin or sends "stop"
    def watch_stdin():
        try:
            for line in sys.stdin:
                if line.strip().lower() in ('stop', 'quit', 'exit'):
                    break
        except Exception:
            pass
        stop_flag.set()
        with cond:
            cond.notify_all()

    watcher = threading.Thread(target=watch_stdin, daemon=True)
    watcher.start()

    emit_status({
        'event': 'ready',
        'backend': 'sounddevice+numpy',
        'device': dev_info.get('name'),
        'native_samplerate': native_rate,
        'capture_samplerate': active_rate,
        'output_samplerate': TARGET_RATE,
        'blocksize': blocksize,
    })

    stdout_buf = sys.stdout.buffer
    with sd.InputStream(
        device=dev_arg,
        channels=CHANNELS,
        samplerate=active_rate,
        blocksize=blocksize,
        dtype='float32',
        callback=audio_callback,
    ):
        while not stop_flag.is_set():
            chunks = []
            with cond:
                if not ring and not stop_flag.is_set():
                    cond.wait(timeout=0.25)
                while ring:
                    chunks.append(ring.popleft())
            if not chunks:
                continue
            combined = np.concatenate(chunks) if len(chunks) > 1 else chunks[0]
            if active_rate != TARGET_RATE:
                combined = resample_to_target(combined, active_rate, TARGET_RATE)
            pcm16 = np.clip(combined * 32767.0, -32768, 32767).astype('<i2')
            try:
                stdout_buf.write(pcm16.tobytes())
                stdout_buf.flush()
            except BrokenPipeError:
                break


def main():
    parser = argparse.ArgumentParser(description='PortAudio SoundDevice + NumPy PCM16 capture')
    parser.add_argument('--list-devices', action='store_true')
    parser.add_argument('--device', default=None)
    parser.add_argument('--block-ms', type=int, default=DEFAULT_BLOCK_MS)
    args = parser.parse_args()

    try:
        if args.list_devices:
            sys.stdout.write(json.dumps({'ok': True, 'devices': list_input_devices()}, ensure_ascii=False) + '\n')
            sys.stdout.flush()
            return
        run_capture(device=args.device, block_ms=args.block_ms)
    except Exception as err:
        emit_status({'event': 'error', 'error': str(err)})
        sys.exit(1)


if __name__ == '__main__':
    main()
