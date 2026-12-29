export const KIND_NAMES = ['이미지', '동영상', '음악', '문서', '압축파일'] as const;

export type KindName = (typeof KIND_NAMES)[number];

export type KindExtensions = Record<KindName, string[]>;

export const DEFAULT_KIND_EXTENSIONS: KindExtensions = {
  이미지: 'jpg jpeg png gif webp bmp tif tiff heic heif svg avif'.split(' '),
  동영상: 'mp4 mov mkv avi wmv webm m4v flv'.split(' '),
  음악: 'mp3 wav flac aac m4a ogg wma aiff'.split(' '),
  문서: 'pdf doc docx xls xlsx ppt pptx txt md rtf csv hwp hwpx odt ods odp pages numbers key'.split(
    ' ',
  ),
  압축파일: 'zip 7z rar tar gz bz2 xz'.split(' '),
};

export const KIND_EXTENSION_LIMIT = 100;

export const KIND_EXTENSION_PATTERN = /^[^\\/\s.]+$/;

const OTHER_KIND = '기타';

export const KINDS = [...KIND_NAMES, OTHER_KIND];

export function cleanExtension(text: string): string {
  const lowerText = text.trim().toLowerCase();

  return lowerText.replace(/^\./, '');
}

export function kindOf(extension: string, kindExtensions: KindExtensions): string {
  const lowerExtension = extension.toLowerCase();
  const found = KIND_NAMES.find((kind) => kindExtensions[kind].includes(lowerExtension));

  return found ?? OTHER_KIND;
}
