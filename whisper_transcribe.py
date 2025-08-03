import sys
import os
import whisper
import argparse

# Tương thích với các phiên bản whisper khác nhau
try:
    from whisper.utils import write_vtt, write_srt
except ImportError:
    def write_vtt(segments, file):
        file.write('WEBVTT\n\n')
        for seg in segments:
            start = seg['start']
            end = seg['end']
            text = seg['text'].strip()
            file.write(f"{format_timestamp(start)} --> {format_timestamp(end)}\n{text}\n\n")
    def write_srt(segments, file):
        for i, seg in enumerate(segments, 1):
            start = seg['start']
            end = seg['end']
            text = seg['text'].strip()
            file.write(f"{i}\n{format_timestamp(start, True)} --> {format_timestamp(end, True)}\n{text}\n\n")
    def format_timestamp(seconds, srt=False):
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        ms = int((seconds - int(seconds)) * 1000)
        if srt:
            return f"{hours:02}:{minutes:02}:{secs:02},{ms:03}"
        else:
            return f"{hours:02}:{minutes:02}:{secs:02}.{ms:03}"

parser = argparse.ArgumentParser(description='Transcribe audio to subtitles using Whisper (small model)')
parser.add_argument('--audio', required=True, help='Path to audio file')
parser.add_argument('--output', required=True, help='Output file prefix (no extension)')
parser.add_argument('--lang', default=None, help='Language code (auto if not set)')
args = parser.parse_args()

audio_path = args.audio
output_prefix = args.output
lang = args.lang

model = whisper.load_model('base')

result = model.transcribe(audio_path, language=lang)

# Save VTT
vtt_path = output_prefix + '.vtt'
with open(vtt_path, 'w', encoding='utf-8') as f:
    write_vtt(result['segments'], file=f)

# Save SRT
srt_path = output_prefix + '.srt'
with open(srt_path, 'w', encoding='utf-8') as f:
    write_srt(result['segments'], file=f)

# Save TXT
txt_path = output_prefix + '.txt'
with open(txt_path, 'w', encoding='utf-8') as f:
    for seg in result['segments']:
        f.write(seg['text'].strip() + '\n')

print(f"VTT: {vtt_path}\nSRT: {srt_path}\nTXT: {txt_path}") 