#!/usr/bin/env python3
"""由产品设计图制作静音预览片。字体文件路径由 --font 参数提供。"""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--font', type=Path, required=True, help='支持中文的 TTF 或 TTC 字体文件')
parser.add_argument('--ffmpeg', default='ffmpeg')
parser.add_argument('--ffprobe', default='ffprobe')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
output = (args.output or root / 'website/assets/product-tour.mp4').resolve()
output.parent.mkdir(parents=True, exist_ok=True)
if not args.font.is_file():
    raise SystemExit('字体文件不存在')
scenes = [
    ('main.png', '一个工作区，连接对话与工具'),
    ('artifacts.png', '让每次协作，都有清晰的成果'),
    ('plugins.png', '按需启用插件，扩展工作方式'),
]
with tempfile.TemporaryDirectory(prefix='jiangxin-product-tour-') as temporary:
    work = Path(temporary)
    # 路径和标题作为独立文件交给滤镜，不拼进 shell 命令。
    shutil.copyfile(args.font, work / 'font.ttc')
    (work / 'notice.txt').write_text('产品设计示意 · 具体功能以当前版本为准', encoding='utf-8')
    (work / 'brand.txt').write_text('匠心', encoding='utf-8')
    segments = []
    for index, (source, title) in enumerate(scenes):
        (work / 'title.txt').write_text(title, encoding='utf-8')
        (work / 'number.txt').write_text(f'{index + 1:02d} / 03', encoding='utf-8')
        segment = work / f'scene-{index}.mp4'
        filters = (
            "scale=1920:1200,zoompan=z='1+0.018*on/167':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=960x600:fps=24,"
            "pad=1280:720:160:84:color=0xf5f9ff,"
            "drawbox=x=159:y=83:w=962:h=602:color=0xcbdaf0:thickness=1,"
            "drawtext=fontfile=font.ttc:textfile=brand.txt:fontcolor=0x165dff:fontsize=24:x=52:y=28,"
            "drawtext=fontfile=font.ttc:textfile=number.txt:fontcolor=0x53657f:fontsize=15:x=w-tw-52:y=34,"
            "drawtext=fontfile=font.ttc:textfile=title.txt:fontcolor=0x172337:fontsize=28:x=(w-tw)/2:y=26,"
            "drawtext=fontfile=font.ttc:textfile=notice.txt:fontcolor=0x53657f:fontsize=14:x=(w-tw)/2:y=697,"
            "format=yuv420p"
        )
        subprocess.run([
            args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
            '-loop', '1', '-framerate', '24', '-i', str(root / 'docs/_images/client-design' / source),
            '-vf', filters, '-frames:v', '168', '-an', '-c:v', 'libx264', '-preset', 'medium',
            '-crf', '23', '-pix_fmt', 'yuv420p', str(segment),
        ], cwd=work, check=True)
        segments.append(segment)
    command = [args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y']
    for segment in segments:
        command += ['-i', str(segment)]
    command += [
        '-filter_complex',
        '[0:v][1:v]xfade=transition=fade:duration=0.5:offset=6.5[first];'
        '[first][2:v]xfade=transition=fade:duration=0.5:offset=13,format=yuv420p[out]',
        '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(output),
    ]
    subprocess.run(command, cwd=work, check=True)
    metadata = subprocess.check_output([
        args.ffprobe, '-v', 'error', '-show_entries',
        'format=duration,size:stream=codec_name,width,height,pix_fmt,r_frame_rate', '-of', 'json', str(output),
    ], text=True)
    print(metadata)
    subprocess.run([
        args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-ss', '2', '-i', str(output),
        '-frames:v', '1', str(output.with_name('product-tour-poster.png')),
    ], check=True)
