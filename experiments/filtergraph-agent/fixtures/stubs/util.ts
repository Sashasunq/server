// Stands in for src/ffmpeg/util/util.ts, whose only external need is
// config.documentDir - and config drags in TypeORM entities. The two pure
// helpers are reproduced exactly as they are in production so generated paths
// and file ids match; documentDir returns the same default the app uses.
export const processFileName = (filename: string) =>
  filename?.replace(/[^a-zA-Z0-9_.-]/g, '') || '';

export const getFileId = (media: { id: string; filename?: string; title?: string }) =>
  `${processFileName(media.id)}_${processFileName(media.filename || media.title || '')}`;

export const documentDir = () => '/tmp/ffmpeglab';
