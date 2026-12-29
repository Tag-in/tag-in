export const CONSENT_NOTICE_TITLE = 'AI에 보내는 정보';

export const CONSENT_NOTICE_POINTS: readonly string[] = [
  'Tag-in은 AI 요청을 자체 서버로 보내지 않고, 여러분이 넣은 API 키의 AI 회사(OpenAI, Anthropic, Google Gemini, OpenRouter)로 바로 보냅니다.',
  '보내는 정보는 대화 내용, 파이프라인 설정, 파일 이름, 폴더 경로, 실행 기록입니다.',
  '기본 설정에서는 파일 내용을 읽는 파이프라인을 AI가 시험·생성·수정하지 못합니다. 다만 파일 내용으로 바꾼 파일 이름은 실행 기록 등에 실려 전달될 수 있습니다.',
  '설정의 "파일 내용 전달"을 허용하면 파일 이름, 시험 결과, 오류 문구를 통해 파일 내용이 전달될 수 있습니다.',
  '받는 회사의 정책에 따라 보관될 수 있습니다.',
];
