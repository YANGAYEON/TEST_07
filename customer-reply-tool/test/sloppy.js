// 개발자가 대충 쓴 메모 → 정리 결과 확인용
const E = require('../js/engine.js');
const S = [
  '로그인 안됨 문의. 확인해보니 세션 만료됨. 서버 재시작함. 다시 로그인 해보라고 하셈',
  '결제 오류 문의 ㅇㅇ 확인함 pg사 쪽 문제였음 지금은 정상 처리됨 재결제 요청',
  '엑셀 다운 안된다고 함 / 파일명에 특수문자 들어가서 그럼 / 수정해서 배포했음 / 다시 받아보라고 하면 됨',
  '화면 깨짐 문의, 크롬 구버전이라 그런듯, 브라우저 업데이트 안내',
  '데이터 안보임 → 권한 설정 누락이었음 → 권한 추가해줌 → 재로그인 필요',
  '알림 안옴. 푸시 설정 꺼져있었음. 설정 켜면 됨',
  '속도 느림 문의 db 인덱스 없어서 그랬음 인덱스 추가함 이제 빠름',
  '비번 초기화 요청함. 초기화 해줬음. 임시비번 메일로 보냄',
];
const mode = process.argv[2] || 'lines';
for (const s of S) {
  const items = E.analyze(s);
  console.log('\n### ' + s);
  if (mode === 'lines') items.forEach(i => console.log(`  [${E.LABEL[i.category]}] ${i.text}  →  ${E.polishSentence(i, { plainTerms: true })}`));
  else console.log(E.buildReply(items, { format: mode, apology: true, plainTerms: true }).text);
}
