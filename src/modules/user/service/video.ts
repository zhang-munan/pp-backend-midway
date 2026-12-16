import { CoolCommException } from '@cool-midway/core';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { stat, open } from 'node:fs/promises';
const run = promisify(execFile);
export async function inspectVideo(path: string) {
  const { size } = await stat(path);
  if (!size || size > 100000000)
    throw new CoolCommException('单段视频不能超过 100 MB');
  const header = Buffer.alloc(12);
  const file = await open(path, 'r');
  try {
    await file.read(header, 0, 12, 0);
  } finally {
    await file.close();
  }
  if (header.toString('ascii', 4, 8) !== 'ftyp')
    throw new CoolCommException('请选择 MP4 或 MOV 视频');
  try {
    const { stdout } = await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-f',
        'mov',
        '-show_entries',
        'format=duration:stream=codec_type,codec_name,width,height,duration',
        '-of',
        'json',
        path,
      ],
      { timeout: 12000 }
    );
    const meta = JSON.parse(stdout);
    const v = meta.streams.find(s => s.codec_type === 'video');
    if (
      !v ||
      !['h264', 'hevc'].includes(v.codec_name) ||
      v.width * v.height > 16777216
    )
      throw new CoolCommException('仅支持 H.264 或 HEVC 视频');
    const seconds = Math.max(
      Number(meta.format.duration),
      Number(v.duration) || 0
    );
    if (!(seconds > 0 && seconds <= 60))
      throw new CoolCommException('单段视频时长不能超过 60 秒');
    return {
      duration: Math.ceil(seconds),
      sizeBytes: size,
      mime: 'video/mp4',
      ext: 'mp4',
    };
  } catch (e) {
    if (e instanceof CoolCommException) throw e;
    throw new CoolCommException(
      e.code === 'ENOENT' ? '服务端未安装 FFmpeg' : '视频格式无效'
    );
  }
}
export async function videoCover(path: string, output: string) {
  await run(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-protocol_whitelist',
      'file',
      '-f',
      'mov',
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      'scale=600:600:force_original_aspect_ratio=decrease',
      '-q:v',
      '4',
      output,
    ],
    { timeout: 20000 }
  );
}
