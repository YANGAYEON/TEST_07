/*!
 * 고객답변 도우미 엔진 (규칙 기반)
 * - 외부 API / 네트워크 / 저장소를 사용하지 않습니다.
 * - 입력에 없는 원인·조치·사실을 만들어내지 않습니다.
 *   (정리 과정에서는 문장 어미·표현만 바꾸고, 빠진 항목은 '추가 확인 필요'로 표시합니다.)
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 분류 항목                                                           */
  /* ------------------------------------------------------------------ */
  var CATEGORIES = [
    { id: 'inquiry', label: '문의 내용', required: false },
    { id: 'result', label: '확인 결과', required: true },
    { id: 'cause', label: '원인', required: true },
    { id: 'action', label: '조치 내용', required: true },
    { id: 'guide', label: '고객 안내사항', required: false }
  ];
  var LABEL = {};
  CATEGORIES.forEach(function (c) { LABEL[c.id] = c.label; });

  var NEED = function (name) { return '[추가 확인 필요: ' + name + ']'; };

  /* ------------------------------------------------------------------ */
  /* 한글 음절 유틸                                                       */
  /* ------------------------------------------------------------------ */
  var JONG = { NONE: 0, N: 4, M: 16, B: 17, SS: 20 };

  function dec(ch) {
    if (!ch) return null;
    var c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) return null;
    return { cho: Math.floor(c / 588), jung: Math.floor((c % 588) / 28), jong: c % 28 };
  }
  function com(cho, jung, jong) {
    return String.fromCharCode(0xac00 + cho * 588 + jung * 28 + jong);
  }
  function setJong(ch, jong) {
    var d = dec(ch);
    return d ? com(d.cho, d.jung, jong) : ch;
  }
  function hasJong(ch) {
    var d = dec(ch);
    return !!(d && d.jong);
  }

  /* ------------------------------------------------------------------ */
  /* 분류 규칙                                                           */
  /* ------------------------------------------------------------------ */
  var RULES = {
    inquiry: [
      /문의/, /접수/, /요청(?:하|했|함|이|을|주|하셨|하심)/,
      /다고\s*(?:하|함|했|연락|말|전화|메일)/,
      /^\S+(?:\s\S+){0,3}\s?문의$/,
      /고객(?:님|사)?\s*(?:이|가|께서|분이|측에서|쪽에서)\s/,
      /불편(?:하다|하다고|을\s*호소|함)/, /불만|항의/,
      /(?:안|못)\s?(?:된다고|되었다고|됐다고|한다고)/
    ],
    result: [
      /확인\s?(?:해\s?보니|해\s?본|결과|했|함|됨|하였|하니|한\s?결과|됐|완료)/,
      /재현/, /점검/, /조회/, /분석/, /로그(?!인|아웃)/, /살펴/, /테스트/, /모니터링/,
      /정상(?:적으로)?\s*(?:동작|작동|처리|출력|표시)/
    ],
    cause: [
      /원인/, /때문/, /(?:으)?로\s*인(?:해|한)/, /탓/,
      /(?:문제|오류|버그|결함|이슈|에러|장애)\s*(?:였|이었|인\s?것|로\s?보|로\s?추정|가\s?있었|가\s?있음|일|가\s?발생)/,
      /누락/, /충돌/, /만료/, /잘못/, /가능성/, /과부하|부하/, /지연/,
      /설정\s*(?:오류|누락|문제|이상)/,
      /서\s*(?:그럼|그랬|그런|그렇)/, /(?:이?라|때문에|탓에)\s*그런/,
      /(?:꺼져|빠져|막혀|잠겨|끊겨|비어|꽉\s?차|밀려)\s?있었/, /구버전|버전이\s?낮/
    ],
    action: [
      /수정(?:했|함|하였|완료|됨|하여|해서|후|해\s?두|해\s?놓)/, /조치/, /배포/, /반영(?:했|함|하였|완료|됨|할)/,
      /패치/, /재시작|재기동|리부팅|재부팅/, /복구/, /초기화(?:했|함|하였|완료)/,
      /변경(?:했|함|하였|완료)/, /처리(?:했|함|하였|완료)/, /해결/, /롤백/, /핫\s?픽스/,
      /업데이트(?:했|함|하였|완료)/, /추가(?:했|함|하였)/, /삭제(?:했|함|하였)/,
      /적용(?:했|함|하였|완료)/, /예정/, /재처리|재발송|재전송/,
      /(?:해|켜|꺼|열어|풀어|넣어|바꿔|보내|채워|돌려)\s?(?:줌|줬|드림|드렸)/, /보냄|보냈|발송(?:함|했)|전송(?:함|했)/,
      /(?:지금은|이제|현재는?)\s*(?:정상|빠름|빨라|잘|해결|원활|문제\s?없)/
    ],
    guide: [
      /안내/, /부탁/, /바랍니다/, /해\s?(?:주시|주세요|달라)/, /(?:하|해|으)(?:라고|도록)/,
      /(?:시도|재접속|재로그인|새로고침|재설치|업데이트)\s*(?:해|하)\s*(?:보|주|면)/,
      /권장/, /주의/, /이용\s*(?:가능|하시)/, /(?:하|으)?면\s*(?:된다|됨|됩니다|돼요)/,
      /고객(?:님)?(?:에게|께|한테)/,
      /(?:라고|도록)\s*(?:하셈|하삼|하기|해\s?줘|전달|말씀|하면)/, /(?:하|으)?셈$/,
      /(?:재로그인|재시도|재결제|재접속|재설치|새로고침|업데이트|로그아웃|다시\s?로그인)\s*(?:필요|요청|부탁|요망|안내)/,
      /\s요청$/
    ]
  };
  // 점수가 같으면 앞쪽 항목 우선 (구체적인 항목 우선)
  var PRIORITY = ['cause', 'action', 'guide', 'inquiry', 'result'];
  // 원인·조치 표현은 '확인' 같은 일반 표현보다 구체적이므로 가중치를 높게 둠
  var WEIGHT = { cause: 1.5, action: 1.5, guide: 1.2, inquiry: 1.2, result: 1 };

  var UNCERTAIN_RE = /(것\s?같|듯(?:하|함|합|싶|$|\s)|추정|아마|보인다|보임|보입니다|보여|가능성|수도\s?있|예상(?:됨|된다|함|합니다|되)|짐작|확실하지|확실치|미확인|확인\s?중|파악\s?중|분석\s?중|조사\s?중|불확실|정확하지\s?않|모르겠|불명)/;

  var INTERNAL_RE = /(소스\s?코드|코드\s?상|쿼리|커밋|브랜치|스택\s?트레이스|exception|NPE|null\s?pointer|레포|깃허브|\bgit\b|jira|지라|티켓|개발팀|내부\s?(?:확인|논의|이슈|사정|정책)|TODO|IP\s?주소|\b\d{1,3}(?:\.\d{1,3}){3}\b|포트|운영\s?DB|DB\s?직접|SQL|테이블|컬럼)/i;

  // '안 보임'(보이지 않음)은 추정 표현 '~로 보임'과 구분
  function isUncertain(s) {
    return UNCERTAIN_RE.test(String(s).replace(/안\s?보(?:임|여|인다|입니다|이고|이는)/g, ''));
  }

  function classify(s) {
    var best = null, bestScore = 0, second = 0;
    PRIORITY.forEach(function (c) {
      var sc = 0;
      RULES[c].forEach(function (r) { if (r.test(s)) sc += WEIGHT[c]; });
      if (sc > bestScore) { second = bestScore; best = c; bestScore = sc; }
      else if (sc > second) { second = sc; }
    });
    if (!best) {
      // 단서가 없는 추정 문장은 대개 원인에 대한 추측
      return { category: isUncertain(s) ? 'cause' : 'result', confidence: 'low' };
    }
    // '확인' 단서만 있는 추정 문장은 원인에 대한 추측으로 봄
    if (best === 'result' && isUncertain(s)) return { category: 'cause', confidence: 'mid' };
    return { category: best, confidence: bestScore > second ? 'high' : 'mid' };
  }

  /* ------------------------------------------------------------------ */
  /* 문장 분리                                                           */
  /* ------------------------------------------------------------------ */
  var BULLET_RE = /^\s*(?:[-*•·▶▷○●■□◆◇※>]+|\d{1,2}[.)](?=\s)|[①-⑳]|[가-하][.)](?=\s))\s*/;
  var SEP = '\u0001';

  // 대충 쓴 메모의 오타·축약·자음 표현 정리 (분류 전에 적용)
  var NORMALIZE = [
    [/(^|[\s,.])[ㄱ-ㅎㅏ-ㅣ]{2,}(?=$|[\s,.])/g, '$1'],
    [/[ㅋㅎㅠㅜ]{2,}/g, ''],
    [/됬/g, '됐'], [/햇(?=음|다|어)/g, '했'], [/했슴/g, '했음'], [/됬슴|됐슴/g, '됐음'], [/있슴/g, '있음'], [/없슴/g, '없음'],
    [/안(?=(?:보|옴|와|오|뜸|떠|나오|나와|나옴|열|들어|받|넘어|눌|먹|맞|되|돼|됨|됐|뜨|움직|바뀌|바뀜|켜|꺼|떠짐))/g, '안 '],
    [/임시\s?비번/g, '임시 비밀번호'], [/비번/g, '비밀번호'],
    [/다운(?!로드)/g, '다운로드'], [/\bpg사/gi, 'PG사'], [/\bdb\b/gi, 'DB'],
    [/(^|\s)(?:걍|그냥|암튼|아무튼|일단은)\s+/g, '$1'],
    [/\s*(?:\/|→|->|=>|▶|➜|>>)\s*/g, '\n']
  ];
  /* 띄어쓰기 자동 교정: 메모에서 자주 붙여 쓰는 패턴만 규칙으로 고칩니다. */
  var JONG_L = 8;
  function jongOf(ch) { var d = dec(ch); return d ? d.jong : -1; }
  var VN = '재시작|재부팅|추가|수정|변경|삭제|초기화|적용|반영|설정|확인|점검|교체|등록|해제|발송|전송|복구|업데이트|만료|누락|완료|발생|처리|배포|재설치|설치|연동|갱신|차단|승인|취소|환불|재발급|발급|요청|조치';
  var SPACING = [
    // 문장부호 뒤
    [/([,!?])(?=[가-힣A-Za-z])/g, '$1 '],
    [/([가-힣])\.(?=[가-힣])/g, '$1. '],
    // 보조용언: 해주세요 → 해 주세요, 해보라고 → 해 보라고
    [/([가-힣]*(?:해|켜|꺼|열어|바꿔|넣어|풀어|보내|채워|돌려|눌러|받아|써|지워|올려|내려|맞춰|알려|확인해))(주세요|주시기|주시면|주십시오|드립니다|드릴게|보시기|보세요|보시면|보라고|보니|봤|봄|봐)/g, '$1 $2'],
    // 명사 + 동작 명사: 서버재시작함 → 서버 재시작함
    [new RegExp('([가-힣]{2,}?)(' + VN + ')(?=함|했|해|됨|되|됐|돼|하|완료|필요|요청|후|중|$|\\s|[.,])', 'g'), function (m, a, b) {
      if (/(?:재|정상|미|추가|임시|최종|다시|바로|직접|먼저|이미)$/.test(a)) return m;
      return a + ' ' + b;
    }],
    [/([가-힣]{2,}?)(과부하|장애|오류|에러|문제|지연|충돌|결과)(?=[가-힣]|$|\s|[.,])/g, function (m, a, b) {
      if (/(?:무|해당|같은|동일|별|큰|이번|기존)$/.test(a) && a.length < 3) return m;
      return a + ' ' + b;
    }],
    [/([가-힣]{2,}?)(다운로드|업로드|로그인|로그아웃|접속|결제|업데이트)(?=할|하|함|했|해|시|$|\s|[.,])/g, function (m, a, b) {
      return /(?:재|정상|미|추가|최종|다시|바로|직접|먼저|이미|자동|간편)$/.test(a) ? m : a + ' ' + b;
    }],
    [/([가-힣]{1,}(?:으로|로|에게|에서|에))(보냄|보내|보냈|전달|발송|접속|이동|안내)/g, function (m, a, b) {
      return /^(?:으로|로|에게|에서|에)$/.test(a) || /(?:메뉴|프로|세|도|기|조|자|하|보|대|파)로$/.test(a) && a.length < 3 ? m : a + ' ' + b;
    }],
    [/([가-힣]) 확인 ?결과 (?=[가-힣A-Za-z])/g, '$1 확인 결과, '],
    [/정상(처리|동작|작동|접속|로그인|출력|표시|조회|결제|이용|사용|진행)/g, '정상 $1'],
    [/(^|[\s,.])(다시|바로|먼저|직접|이제|지금은|현재)(?![은는이가을를도의에적만부\s.,]|$)(?=[가-힣])/g, '$1$2 '],
    // 의존명사: 할수있음, 할때, 인것같음, 확인중, 삭제후
    [/([가-힣])(수)(?=\s?(?:있|없))/g, function (m, a, b) { return jongOf(a) === JONG_L ? a + ' ' + b : m; }],
    [/([가-힣])(때)(?=[가-힣\s.,]|$)/g, function (m, a, b) { return jongOf(a) === JONG_L ? a + ' ' + b : m; }],
    [/([가-힣])(것)/g, function (m, a, b) { var j = jongOf(a); return (j === JONG.N || j === JONG_L) ? a + ' ' + b : m; }],
    [/것(같|으로|이었|입니|임|이다)/g, function (m, b) { return b === '같' ? '것 같' : m; }],
    [/(하는|되는|확인|처리|진행|분석|점검|조사|검토|파악|수정|작업|반영|배포|테스트|조치)중(?=$|[\s,.]|이|인|입|임|에|으로|입니다)/g, '$1 중'],
    [new RegExp('(' + VN + '|로그인|접속|결제|설치|하고|한|된)후(?=$|[\\s,.]|에|로|부터|다시)', 'g'), '$1 후'],
    // 부정: 로그인안됨 → 로그인 안 됨
    [/([가-힣])안(?=\s?(?:됨|되|돼|됐|보|옴|와|오|뜸|떠|나|열|들|받|넘|눌|먹|맞|뜨|움|바|켜|꺼))/g, function (m, a) {
      return /[불미편보제방평치]/.test(a) ? m : a + ' 안';
    }],
    // 연결 표현
    [/([됨함음임])(문의|요청|확인)/g, '$1 $2'],
    [/(라고|도록)(하셈|하삼|하기|해|하면|전달|안내|요청|부탁)/g, '$1 $2'],
    [/([가-힣]면)(됨|된다|돼요|됩니다|돼)(?=$|[\s,.])/g, '$1 $2'],
    [/(사|서버|업체|고객님?|은행|본사|상대방?|협력사|외부|카드사|통신사)(쪽|측(?![정면근량]))/g, '$1 $2'],
    [/(쪽|측)(문제|오류|원인|장애|에러)/g, '$1 $2'],
    [/\s{2,}/g, ' ']
  ];
  function fixSpacing(t) {
    return String(t).split('\n').map(function (line) {
      return applyList(line, SPACING).replace(/^\s+|\s+$/g, '');
    }).join('\n');
  }

  function normalize(t) {
    return fixSpacing(applyList(String(t || ''), NORMALIZE));
  }

  function splitSentences(text) {
    if (!text) return [];
    var t = normalize(String(text).replace(/\r/g, ''));
    // "~했고, ~" / "~였으며, ~" 형태의 연결 문장은 나눔
    t = t.replace(/(었|였|았|했|됐|겼|졌)(고|으며),\s*/g, function (m, a) { return a + '다.\n'; });
    var out = [];
    t.split(/\n+/).forEach(function (line) {
      line = line
        .replace(/([.!?。])\s+/g, '$1' + SEP)
        .replace(/(니다|했다|였다|었다|았다|됐다|된다|한다|이다|있다|없다|[았었였했됐랬갔왔봤줬켰썼났렸졌겼]음|있음|없음|함|됨|임|어요|해요|돼요|에요|예요|세요|보냄|느림|빠름|깨짐|꺼짐|켜짐|바뀜|멈춤|끊김|생김|보임|나옴|안 옴|뜸|해줌|그럼|듯|문의(?!\s?(?:내용|건|사항|주신|하신|드린|드림|가|를|에|하|한|했|함|드))|필요|요청|안내(?!\s?(?:메일|문자|문구|사항|드림|드렸|해|했|함|드려|예정|완료)))\s*,?\s+(?!(?:문의|요청|관련|건|접수|들어옴|필요|요망|부탁|드림|드려야|해야|함|했음|예정|완료)(?:\s|$|[.,]))(?=[가-힣A-Za-z0-9"'(\[])/g, '$1' + SEP)
        .replace(/(문의|요청|안내|필요|됨|함|음|임|듯|옴|짐|김|럼|뜸|보임|깨짐)\s*,\s*/g, '$1' + SEP);
      line.split(SEP).forEach(function (p) {
        p = p.replace(BULLET_RE, '').trim();
        if (p.replace(/[\s.。!?~]/g, '').length >= 2) out.push(p);
      });
    });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* 표현 정리                                                           */
  /* ------------------------------------------------------------------ */
  var CASUAL = [
    [/[ㅋㅎㅠㅜ]+/g, ''],
    [/(^|\s)지금은\s/g, '$1현재는 '], [/(^|\s)이제\s/g, '$1현재는 '], [/(^|\s)아까\s/g, '$1앞서 '],
    [/([가-힣A-Za-z0-9]+)\s쪽(?=\s|에|의|$)/g, '$1 측'],
    // 원인 표현: "~서 그럼" → "~서 발생한 문제입니다"
    [/((?:이?라|해서|아서|어서|여서|라서|때문에|탓에|[가-힣]서))\s*그런\s?(?:듯(?:함|해요|합니다)?|것\s?같(?:음|아요|습니다|다)|거\s?같(?:음|아요|다))\s*$/, '$1 발생한 것으로 보입니다'],
    [/([가-힣]서)\s*그랬(?:음|다|어요|습니다)\s*$/, '$1 발생한 문제였습니다'],
    [/([가-힣]서)\s*그럼\s*$/, '$1 발생한 문제입니다'],
    [/([가-힣]서)\s*그래요\s*$/, '$1 발생한 문제입니다'],
    [/누락이었(?=음|다|어요|습니다)/g, '누락되어 있었'],
    [/([가-힣]{2,})\s해\s?(?=줌|줬|드|주세|주시|줘)/g, function (m, w) { return /^(?:다시|바로|빨리|먼저|같이|모두|그냥)$/.test(w) ? m : w + '해 '; }],
    [/(꺼져|켜져|빠져|막혀|잠겨|끊겨|들어가|되어|돼|열려|닫혀|걸려)있/g, '$1 있'],
    [/(현재는)\s*(?:빠름|빨라짐|빨라졌음|빨라요|빠릅니다)\s*$/, '$1 속도가 개선되었습니다'],
    [/(현재는)\s*(?:잘\s?됨|잘\s?돼요|잘\s?됩니다|정상임|정상|정상입니다)\s*$/, '$1 정상적으로 이용하실 수 있습니다'],
    [/(로그인|로그아웃|업데이트|설치|재설치|삭제|확인|설정|시도|재시도|접속|재접속|새로고침|재결제|결제|다운로드)\s해(?=\s?보|\s?주|라|서|도|야)/g, '$1해'],
    [/\^\^|;;+/g, ''],
    [/근데/g, '그런데'],
    [/그래서\s*/g, '이에 따라 '],
    [/일단\s*/g, '우선 '],
    [/(^|\s)좀\s+/g, '$1'],
    [/(엄청|되게|완전)\s+/g, '매우 '],
    [/안(된|되|돼|됨|됐)/g, '안 $1'],
    [/못(했|함|함)/g, '못 $1'],
    [/([가-힣])\s?거\s?같/g, '$1 것 같'],
    [/알고\s?보니\s*/g, '확인 결과 '],
    [/로그\s(?=확인|조회|분석)/g, '로그를 '],
    [/확인\s?해\s?보니(?:까)?\s*,?\s*/g, '확인한 결과, '],
    [/(?:봤|보았)더니\s*,?\s*/g, '확인한 결과, '],
    [/(\S)\s보니(?:까)?\s*,?\s*/g, '$1 확인한 결과, '],
    [/([가-힣]{2})해서(?=\s)/g, '$1하여'],
    [/했는데\s*,?/g, '했으나'],
    [/\s{2,}/g, ' ']
  ];

  var JARGON = [
    [/핫\s?픽스/g, '긴급 수정'],
    [/롤백/g, '이전 버전으로 복구'],
    [/디플로이/gi, '반영'],
    [/재배포/g, '재반영'],
    [/배포/g, '반영'],
    [/리부팅|재부팅|재기동|리스타트/g, '재시작'],
    [/\bDB\b/g, '데이터베이스'],
    [/디비/g, '데이터베이스'],
    [/버그/g, '오류'],
    [/에러/g, '오류'],
    [/이슈/g, '문제'],
    [/픽스/g, '수정'],
    [/캐쉬/g, '캐시'],
    [/서버\s?다운/g, '서버 장애']
  ];

  function applyList(s, list) {
    list.forEach(function (r) { s = s.replace(r[0], r[1]); });
    return s;
  }

  function stripEnd(s) {
    return s.replace(/[\s.。!~…]+$/, '').trim();
  }

  // 문장 끝을 합쇼체(-습니다/-ㅂ니다)로 정리
  function toFormal(s) {
    s = stripEnd(s);
    if (!s) return s;
    if (/\?$/.test(s)) return s;
    if (/주세요$/.test(s)) return s.replace(/주세요$/, '주시기 바랍니다');
    if (/(?:니다|바랍니다|십시오)$/.test(s)) return s;

    var YO = [
      [/(?:이에요|예요|에요)$/, '입니다'],
      [/됐어요$/, '되었습니다'],
      [/했어요$/, '했습니다'],
      [/해요$/, '합니다'],
      [/돼요$/, '됩니다'],
      [/있어요$/, '있습니다'],
      [/없어요$/, '없습니다'],
      [/같아요$/, '같습니다'],
      [/([었았였])어요$/, '$1습니다']
    ];
    for (var i = 0; i < YO.length; i++) {
      if (YO[i][0].test(s)) return fix(s.replace(YO[i][0], YO[i][1]));
    }

    // 해 줌 → 해 드렸습니다 (고객에게 해 드린 조치)
    if (/(?:해|켜|꺼|열어|풀어|넣어|바꿔|채워|돌려)\s?(?:줌|줬음|줬다|줬어요|드림|드렸음|드렸다)$/.test(s)) {
      return s.replace(/\s?(?:줌|줬음|줬다|줬어요|드림|드렸음|드렸다)$/, ' 드렸습니다');
    }
    if (/(?:보냄|보냈음|보냈다|보내\s?줌|보내\s?드림)$/.test(s)) return s.replace(/(?:보냄|보냈음|보냈다|보내\s?줌|보내\s?드림)$/, '보내 드렸습니다');
    // 안 옴 → 오지 않습니다, 안 보임 → 보이지 않습니다
    var neg = s.match(/안\s([가-힣]*)([가-힣])$/);
    if (neg && dec(neg[2]) && dec(neg[2]).jong === JONG.M && neg[2] !== '됨' && neg[2] !== '함') {
      return s.slice(0, neg.index) + neg[1] + setJong(neg[2], 0) + '지 않습니다';
    }

    // 안 됨 / 못 함
    if (/\s?안\s?(?:됨|됐음|됐다|되었음|되었다)$/.test(s)) {
      return s.replace(/(\S*)\s?안\s?(?:됨|됐음|됐다|되었음|되었다)$/, function (m, w) {
        return w + (/(?:이|가|은|는|도)$/.test(w) ? ' ' : '') + '되지 않았습니다';
      });
    }
    if (/\s?못\s?(?:함|했음|했다)$/.test(s)) return s.replace(/\s?못\s?(?:함|했음|했다)$/, '하지 못했습니다');

    // 면 됨 / 면 된다
    if (/면\s*(?:됨|된다)$/.test(s)) return s.replace(/(?:됨|된다)$/, '됩니다');

    // ~다
    var m = s.match(/([가-힣])다$/);
    if (m) {
      var prev = m[1];
      var base = s.slice(0, -2);
      var d = dec(prev);
      if (prev === '는') return base + '습니다';                 // 먹는다 → 먹습니다
      if (prev === '이') return base + '입니다';                 // 때문이다 → 때문입니다
      if (d && d.jong === JONG.N) return base + setJong(prev, JONG.B) + '니다'; // 된다 → 됩니다
      if (d && d.jong) return fix(base + prev + '습니다');       // 했다 → 했습니다
      if ('하되리르쁘프크지치기주보오가나내서'.indexOf(prev) >= 0) return base + setJong(prev, JONG.B) + '니다';
      return base + prev + '입니다';                            // 문제다 → 문제입니다
    }

    // ~함 / ~됨 / ~음 / ~임
    var last = s.slice(-1);
    var before = s.slice(0, -1);
    if (last === '함') {
      if (/고$/.test(before)) return before + '합니다';         // ~다고 함 → ~다고 합니다
      if (/(?:필요|가능|불가|불가능|동일|유사|상이|정상|원활|존재)\s*$/.test(before)) return before + '합니다';
      return before + '했습니다';                                // 수정함 → 수정했습니다
    }
    if (last === '됨') {
      if (/(?:예상|추정|판단|생각|우려|필요)\s*$/.test(before)) return before + '됩니다';
      return before + '되었습니다';                              // 완료됨 → 완료되었습니다
    }
    if (last === '음') {
      var p = before.slice(-1);
      if (hasJong(p)) return fix(before + '습니다');            // 있음 → 있습니다
      return s;
    }
    if (last === '임') return before + '입니다';
    if ('름림뀜춤뜸옴힘'.indexOf(last) >= 0 && before.length) return before + setJong(last, JONG.B) + '니다'; // 빠름 → 빠릅니다
    if (last === '짐') return before + '졌습니다';
    if (last === '김') return before + '겼습니다';

    // 명사형 종결
    var NOUN_END = [
      [/(필요|가능|불가|불가능)$/, '$1합니다'],
      [/(완료)$/, '$1되었습니다'],
      [/(예정|상태|중|정상|상황|단계)$/, '$1입니다'],
      [/(확인|수정|조치|반영|처리|적용|변경|복구|삭제|추가|재시작|초기화|요청|전달|점검|테스트|등록|해제|교체|업데이트)$/, '$1했습니다']
    ];
    for (var j = 0; j < NOUN_END.length; j++) {
      if (NOUN_END[j][0].test(s)) return s.replace(NOUN_END[j][0], NOUN_END[j][1]);
    }
    return s;
  }

  function fix(s) {
    return s.replace(/됐습니다$/, '되었습니다').replace(/됐었습니다$/, '되었었습니다');
  }

  // 확인되지 않은 내용은 확정적으로 쓰지 않음
  function soften(s, uncertain) {
    s = s
      .replace(/(인|한|된|던)\s?것\s?같습니다$/, '$1 것으로 보입니다')
      .replace(/것\s?같습니다$/, '것으로 보입니다')
      .replace(/(일|할|될)\s?수도\s?있습니다$/, '$1 가능성이 있습니다')
      .replace(/(인|한)\s?듯(?:합니다|싶습니다)$/, '$1 것으로 보입니다')
      .replace(/(\S)\s?듯(?:합니다|싶습니다)$/, '$1 것으로 보입니다')
      .replace(/(^|\s)아마(?:도)?\s+/g, '$1');
    if (!uncertain) return s;
    if (/(추정|보입니다|가능성|확인\s?중|파악\s?중|분석\s?중|조사\s?중|예상|판단됩니다|필요합니다|않습니다)/.test(s)) return s;
    if (/입니다$/.test(s)) return s.replace(/입니다$/, '인 것으로 추정됩니다');
    if (/했습니다$/.test(s)) return s.replace(/했습니다$/, '한 것으로 추정됩니다');
    if (/되었습니다$/.test(s)) return s.replace(/되었습니다$/, '된 것으로 추정됩니다');
    if (/([가-힣])습니다$/.test(s)) return s.replace(/습니다$/, '는 것으로 추정됩니다');
    var m = s.match(/([가-힣])니다$/);
    if (m) {
      var d = dec(m[1]);
      if (d && d.jong === JONG.B) return s.slice(0, -3) + com(d.cho, d.jung, 0) + '는 것으로 추정됩니다';
    }
    return s;
  }

  function finalize(s) {
    s = s.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').trim();
    if (!s) return s;
    if (!/[.!?]$/.test(s)) s += '.';
    return s;
  }

  // 대충 쓴 메모에서 빠진 조사(을/를, 이/가) 보충
  // 이미 조사·어미가 붙은 말 (명사 끝 글자와 겹치는 도·면·서·고 등은 어미 형태일 때만)
  var NO_PARTICLE = /(?:을|를|이|가|은|는|에|에서|로|으로|만|과|와|의|께|한테|후|중|전|시|및|등|(?:아|어|여|해|져|워|와|봐|돼|라|려|켜|꺼)서|(?:하|되|있|없|했|됐|았|었)고|(?:하|되|해)여|되어|해져|져|돼|놓여|채워|비워|(?:이)?라|며|(?:하|으|되)면|도록|지만|는데|때문에|탓에|었|았|했|서도|에도|까지|부터|처럼|보다)$/;
  var ADVERB_WORD = /^(?:수|수도|수는|수만|것도|다시|바로|모두|전체|일괄|임시|긴급|우선|즉시|추가로|정상|정상적으로|직접|새로|해당|이미|오늘|금일|어제|내일|방금|지금|현재|현재는|완전|빠르게|급히|일부|전부|함께|같이|미리|계속|자동|자동으로|수동|수동으로|재|추가|확인|처리|수정|완료|반영|요청|안내|재현|배포|재배포|조치|적용|작업|설치|업데이트|점검|패치|교체|등록|복구|테스트|검토|변경|삭제|초기화|재시작)$/;
  var OBJ_VERB = '해결|수정|추가|변경|삭제|재시작|초기화|적용|반영|설정|점검|교체|등록|해제|발송|전송|복구|업데이트|재설정|재발급|발급|활성화|비활성화|켜|꺼|열어|바꿔|보내|보냄|보냈|풀어|넣어|늘려|줄여|돌려';
  var SUBJ_NOUN_VERB = '만료|누락|중단|종료|차단|해제|초기화|완료|변경|지연|발생|포함';   // 뒤에 됨/되/했 등이 올 때만
  var SUBJ_VERB = '꺼져|켜져|빠져|막혀|잠겨|끊겨|깨짐|깨져|안 됨|안 되|안 된|안 됐|안 돼|안 옴|안 온|안 오|안 와|안 보|안 뜸|안 나|안 열|안 들어|느림|느려|들어가|들어간|들어있|없어|없었|없음|있어서|있었|있음|멈춤|멈췄|튕김|끊김';
  function hasParticle(w) {
    return NO_PARTICLE.test(w) || (w.length >= 3 && /[도면]$/.test(w));   // 서버도, 화면은 X / 속도, 화면 O
  }
  function addParticles(s) {
    var objRe = new RegExp('([가-힣A-Za-z0-9]+)\\s(' + OBJ_VERB + ')(?=했|함|해|하였|하여|하고|하면|후|완료|드|줌|줬|면|서|고|$|\\s?드|\\s?줌|\\s?줬|었|냄|냈|\\.)', 'g');
    s = s.replace(objRe, function (m, w, v) {
      if (hasParticle(w) || ADVERB_WORD.test(w) || /[0-9]$/.test(w)) return m;
      return w + pp(w, '을', '를') + ' ' + v;
    });
    var subj = function (m, sp, w, v) {
      if (hasParticle(w) || ADVERB_WORD.test(w) || /[0-9]$/.test(w)) return m;
      // '남아 있음', '바뀌어 있었음'처럼 동사 + 있다 형태는 조사를 붙이지 않음
      if (/^있/.test(v) && /(?:남아|바뀌어|들어|열려|걸려|막혀|잠겨|붙어|박혀|숨겨|빠져|묶여|꽂혀|적혀|써|놓여|담겨|쌓여|걸어|켜|꺼|되어|돼|해)$/.test(w)) return m;
      return sp + w + pp(w, '이', '가') + ' ' + v;
    };
    s = s.replace(new RegExp('(^|\\s)([가-힣A-Za-z0-9]+)\\s(' + SUBJ_NOUN_VERB + ')(?=됨|되|됐|돼|했|함|하|\\s?$)', 'g'), subj);
    s = s.replace(new RegExp('(^|\\s)([가-힣A-Za-z0-9]+)\\s(' + SUBJ_VERB + ')', 'g'), subj);
    s = s.replace(/(^|\s)([가-힣A-Za-z0-9]+)\s(확인|해결|수정|반영|복구|처리)(?=됨|되|됐|돼)/g, subj);
    // "임시 비밀번호 메일로 보냄" → "임시 비밀번호를 메일로 보냄"
    s = s.replace(/([가-힣A-Za-z0-9]+)\s((?:메일|이메일|문자|카톡|SMS|휴대폰|팩스)\S*로)\s(보내|보냄|보냈|발송|전송)/g, function (m, w, via, v) {
      if (hasParticle(w) || ADVERB_WORD.test(w)) return m;
      return w + pp(w, '을', '를') + ' ' + via + ' ' + v;
    });
    return s;
  }
  function pp(word, withJong, noJong) {
    var last = word.slice(-1);
    var d = dec(last);
    if (!d) return /[013678LMNRlmnr]$/.test(word) ? withJong : noJong;
    return d.jong ? withJong : noJong;
  }

  function baseClean(raw, opts) {
    var s = normalize(String(raw)).replace(/\n/g, ' ').replace(BULLET_RE, '');
    s = applyList(s, CASUAL);
    // 용어를 먼저 바꾼 뒤 조사를 붙여야 '오류가', '데이터베이스를'처럼 받침에 맞는 조사가 붙음
    if (opts.plainTerms) s = applyList(s, JARGON);
    s = addParticles(s);
    s = s.replace(/고객(?!님|사|센터|정보|번호|명)/g, '고객님');
    return stripEnd(s.trim());
  }

  function polishSentence(item, opts) {
    var s = baseClean(item.text, opts);
    s = s.replace(/([가-힣A-Za-z0-9]+?)(?:이라|라)\s발생한/, function (m, w) {
      var d = dec(w.slice(-1));
      return w + (d && d.jong && d.jong !== 8 ? '으로' : '로') + ' 인해 발생한';
    });
    if (item.category === 'guide') s = toGuide(s);
    else s = toFormal(s);
    s = soften(s, item.uncertain);
    return finalize(s);
  }

  // 안내사항: "고객에게 ~하라고 안내 필요" → "~하시기 바랍니다"
  function toGuide(s) {
    s = s.replace(/^고객님?\s*(?:에게|께|한테|측에|쪽에)\s*/, '');
    s = s.replace(/(라고|도록)\s*(?:하셈|하삼|하기|해\s?줘|해\s?주기|하면\s?(?:됨|돼|된다|됩니다))$/, '$1 안내');
    var need = s.match(/^(.*?)(재로그인|재시도|재결제|재접속|재설치|새로고침|업데이트|로그아웃|다시\s?로그인|다시\s?시도|다시\s?접속)\s*(?:이|가)?\s*(?:필요(?:함|합니다)?|요망|요청|부탁)$/);
    if (need) return need[1] + need[2].replace(/\s/g, ' ') + '해 주시기 바랍니다';
    var marked = false;
    s = s.replace(/\s*(?:안내|요청|전달|공지|말씀)\s*(?:를|을)?\s*(?:필요|해야\s*(?:함|한다|합니다|할\s*듯)|요망|바람|부탁|드림|드리기|함|했음|하기|해\s*주세요|해야\s*됨|예정|드려야\s*함|드리면\s*됨)?\s*$/, function () {
      marked = true; return '';
    });
    s = s.trim();
    if (!marked && /\s*(?:부탁(?:함|드림)?|요망|바람)$/.test(s)) {
      return s.replace(/\s*(?:부탁(?:함|드림)?|요망|바람)$/, ' 부탁드립니다');
    }
    if (marked) {
      if (/해\s?달라고$/.test(s)) return s.replace(/해\s?달라고$/, '해 주시기 바랍니다');
      if (/(?:하|해)\s?보라고$/.test(s)) return s.replace(/(?:하|해)\s?보라고$/, '해 보시기 바랍니다');
      if (/시도록$/.test(s)) return s.replace(/시도록$/, '시기 바랍니다');
      if (/(?:으)?라고$|도록$/.test(s)) return s.replace(/라고$|도록$/, '시기 바랍니다');
      if (/(?:하면|으면|면)\s*(?:된다고|된다는|됨을|된다)$/.test(s)) return s.replace(/(?:된다고|된다는|됨을|된다)$/, '됩니다').replace(/하면\s/, '하시면 ');
      // "브라우저 업데이트" → "브라우저를 업데이트해 주시기 바랍니다"
      var vn = s.match(/^(.*?)(?:([가-힣A-Za-z0-9]+)\s)?(업데이트|재설치|설치|삭제|확인|설정|재시작|새로고침|재로그인|로그아웃|로그인|변경|등록|재부팅|재실행|실행|초기화|입력|재입력|선택|저장|다운로드|재결제|결제|재시도|시도|접속|재접속)$/);
      if (vn) {
        var obj = vn[2] ? vn[2] + (hasParticle(vn[2]) || ADVERB_WORD.test(vn[2]) ? '' : pp(vn[2], '을', '를')) + ' ' : '';
        return vn[1] + obj + vn[3] + '해 주시기 바랍니다';
      }
      if (/[가-힣A-Za-z0-9)]$/.test(s) && !/다$/.test(s)) return s + ' 부탁드립니다';
      return toFormal(s);
    }
    s = toFormal(s);
    // 켜면 됩니다 → 켜시면 됩니다
    s = s.replace(/([가-힣])면\s(됩니다)$/, function (m, c, d) {
      if (c === '시') return m;
      if (c === '으') return '으시면 ' + d;
      var x = dec(c);
      return x && !x.jong ? c + '시면 ' + d : m;
    });
    return s;
  }

  /* ------------------------------------------------------------------ */
  /* 문의 내용 → 주제 구                                                   */
  /* ------------------------------------------------------------------ */
  function inquiryTopic(raw, opts) {
    var s = baseClean(raw, opts);
    s = s.replace(/^(?:오늘|어제|금일|방금|아까|오전에|오후에)?\s*(?:고객님?|고객사|사용자|이용자|업체|거래처)\s*(?:이|가|께서|측에서|쪽에서|분이|분께서|측|쪽)?\s+/, '');
    var quoted = false;
    var t = s.replace(/\s*(?:이)?(?:라)?고\s*(?:(?:고객님?|사용자|이용자|고객사)\s*(?:이|가|께서|측에서)?\s*)?(?:문의|요청|연락|말씀|전화|메일|하심|하셨|함|했|합니다|옴|왔|접수|불만|항의|얘기|이야기).*$/, function () {
      quoted = true; return '';
    });
    if (!quoted) {
      t = t.replace(/\s*(?:관련|에\s?대해|에\s?대한|에\s?관한)?\s*(?:문의|요청|접수|불만|항의|연락)\s*(?:가|를|이|을)?\s*(?:함|했|하셨|하심|옴|들어옴|들어왔|됨|됐|있었|있음|있다|왔|주셨|드림|건|있습니다|주셨습니다)?\s*$/, '');
    }
    t = t.trim();
    if (!t || t.length > 60) return null;
    if (/다$/.test(t)) {
      var stem = t.slice(0, -1);
      var last = stem.slice(-1);
      var d = dec(last);
      if (last === '는') return stem + ' 현상';
      if (last === '이') return null;
      if (last === '있' || last === '없') return stem + '는 현상';
      if (d && d.jong === JONG.N) return stem.slice(0, -1) + setJong(last, 0) + '는 현상'; // 된다 → 되는
      if (d && !d.jong && '리르쁘프크'.indexOf(last) >= 0) return stem.slice(0, -1) + setJong(last, JONG.N) + ' 현상'; // 느리다 → 느린
      return t.replace(/됐다$/, '되었다') + '는 내용';
    }
    // 명사형(-ㅁ) 종결: 느림 → 느린 현상, 안 됨 → 안 되는 현상
    var tl = t.slice(-1), tb = t.slice(0, -1), td = dec(tl);
    if (tl === '함') return tb + '하는 현상';
    if (tl === '됨') return tb + '되는 현상';
    if (/(?:있|없)음$/.test(t)) return t.slice(0, -1) + '는 현상';
    if (tl !== '음' && td && td.jong === JONG.M && tb.length) {
      var negT = t.match(/^(.*?)안\s([가-힣]*)$/);
      if (negT) return negT[1] + negT[2].slice(0, -1) + setJong(tl, 0) + '지 않는 현상';   // 안 보임 → 보이지 않는 현상
      if ('름림움'.indexOf(tl) >= 0) return tb + setJong(tl, JONG.N) + ' 현상';          // 느림 → 느린 현상
      return tb + setJong(tl, 0) + '는 현상';                                             // 깨짐 → 깨지는 현상
    }
    if (!quoted && /[가-힣A-Za-z0-9)]$/.test(t) && !/(?:함|됨|음|요|임)$/.test(t)) return t + ' 건';
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* 분석                                                                */
  /* ------------------------------------------------------------------ */
  var SYMPTOM_RE = /(안\s?(?:됨|되|돼|옴|와|보|뜸|나|열|들어)|오류|에러|느림|느려|깨짐|깨져|멈춤|튕김|끊김|먹통|실패)/;
  function analyze(text) {
    var items = analyzeRaw(text);
    // 문의 문장이 없고 첫 문장이 증상만 적은 메모라면 문의 내용으로 봄
    var hasInquiry = items.some(function (i) { return i.category === 'inquiry'; });
    if (!hasInquiry && items.length > 1) {
      var f = items[0];
      if (SYMPTOM_RE.test(f.text) && !/(확인|원인|때문|그럼|그랬|수정|조치)/.test(f.text)) {
        f.category = f.autoCategory = 'inquiry';
        f.confidence = 'mid';
      }
    }
    return items;
  }
  function analyzeRaw(text) {
    return splitSentences(text).map(function (s, i) {
      var c = classify(s);
      return {
        id: 's' + i,
        text: s,
        category: c.category,
        autoCategory: c.category,
        confidence: c.confidence,
        uncertain: isUncertain(s),
        internal: INTERNAL_RE.test(s),
        include: true
      };
    });
  }

  /* ------------------------------------------------------------------ */
  /* 답변 생성                                                           */
  /* ------------------------------------------------------------------ */
  function group(items, opts) {
    var g = { inquiry: [], result: [], cause: [], action: [], guide: [] };
    items.forEach(function (it) {
      if (!it.include) return;
      var t = polishSentence(it, opts);
      if (/^(?:확인|점검|조회|확인\s?완료)(?:했습니다|하였습니다|되었습니다|완료되었습니다)?\.$/.test(t)) return;
      g[it.category].push({ item: it, text: t });
    });
    return g;
  }

  function texts(arr) { return arr.map(function (x) { return x.text; }); }
  function anyUncertain(arr) { return arr.some(function (x) { return x.item.uncertain; }); }

  function topicOf(g, opts) {
    for (var i = 0; i < g.inquiry.length; i++) {
      var t = inquiryTopic(g.inquiry[i].item.text, opts);
      if (t) return t;
    }
    return null;
  }

  function prefixFirst(arr, prefix, skipRe) {
    if (!arr.length) return arr;
    var out = arr.slice();
    if (!skipRe.test(out[0])) out[0] = prefix + out[0];
    return out;
  }

  function greeting(opts) {
    var name = (opts.customerName || '').trim();
    return '안녕하세요, ' + (name ? name.replace(/\s*님$/, '') + '님' : '고객님') + '.';
  }
  function signature(opts) {
    var s = (opts.sender || '').trim();
    return s ? s + ' 드림' : '';
  }

  var UNCERTAIN_NOTE = '※ 위 원인은 현재까지 확인된 내용을 바탕으로 한 추정이며, 추가 확인이 필요합니다.';

  /* 어떤 항목이 비었을 때 '[추가 확인 필요]'를 보여줄지
   * - 확인 결과: 원인·조치가 있으면 따로 없어도 됨 → 표시하지 않음
   * - 원인: 장애·오류 문의인데 원인이 없을 때만 (단순 요청 처리 건은 원인이 필요 없음)
   * - 조치 내용: 조치도, 고객 안내사항도 없을 때만 */
  var REQUEST_RE = /(요청|신청|발급|해지|등록|해\s?달라|해\s?주세요|변경\s?원|문의\s?드림|궁금)/;
  function needsOf(g, opts) {
    var skip = (opts && opts.skip) || [];
    var inq = g.inquiry.map(function (x) { return x.item.text; }).join(' ');
    var isRequest = inq && REQUEST_RE.test(inq) && !SYMPTOM_RE.test(inq);
    var n = {
      result: false,
      cause: !g.cause.length && !isRequest,
      action: !g.action.length && !g.guide.length
    };
    Object.defineProperty(n, 'isRequest', { value: !!isRequest, enumerable: false });
    skip.forEach(function (k) { n[k] = false; });
    return n;
  }

  // 확인 결과 + 원인을 한 문단으로
  function findingParagraph(g, need, withNote) {
    var arr = texts(g.result).concat(texts(g.cause));
    if (!arr.length) return need.cause ? NEED('원인') : '';
    arr = prefixFirst(arr, '확인 결과, ', /^(?:확인|점검|조회|분석|로그|테스트|살펴|재현|현재)|결과,/);
    var out = arr.join(' ');
    if (!g.cause.length && need.cause) out += ' ' + NEED('원인');
    if (withNote && g.cause.length && anyUncertain(g.cause)) out += '\n' + UNCERTAIN_NOTE;
    return out;
  }

  function actionParagraph(g, need) {
    var a = texts(g.action);
    if (!a.length) return need.action ? NEED('조치 내용') : '';
    return prefixFirst(a, need.isRequest ? '요청하신 대로 ' : '이에 ', /^(?:이에|현재|우선|해당|따라서|그래서|이에 따라|조치|금일|오늘|내일|추후|임시|추가로)/).join(' ');
  }

  function guideParagraph(g) {
    if (!g.guide.length) return '';
    var gd = texts(g.guide);
    if (/(?:바랍니다|부탁드립니다)\.$/.test(gd[0])) {
      gd = prefixFirst(gd, '번거로우시겠지만 ', /^(?:번거|혹시|만약|만일|참고|추가로|또한)/);
    }
    return gd.join(' ');
  }

  function closing(opts) {
    var tail = ['추가로 궁금하신 점이 있으시면 언제든지 문의해 주시기 바랍니다.', '감사합니다.'];
    var sig = signature(opts);
    if (sig) tail.push(sig);
    return tail.join('\n');
  }

  function buildConcise(g, opts) {
    var need = needsOf(g, opts);
    var topic = topicOf(g, opts);
    var lines = [greeting(opts), (need.isRequest ? '요청하신 ' : '문의하신 ') + (topic || '내용') + '에 대해 안내드립니다.', ''];
    var body = [];
    if (!g.cause.length && !g.action.length) body = body.concat(texts(g.result));
    body = body.concat(g.cause.length ? texts(g.cause) : (need.cause ? [NEED('원인')] : []));
    body = body.concat(g.action.length ? texts(g.action) : (need.action ? [NEED('조치 내용')] : []));
    if (body.length) lines.push(body.join(' '));
    if (g.guide.length) lines.push(texts(g.guide).join(' '));
    lines.push('', '감사합니다.');
    var sig = signature(opts);
    if (sig) lines.push(sig);
    return lines.join('\n');
  }

  function buildPolite(g, opts) {
    var need = needsOf(g, opts);
    var topic = topicOf(g, opts);
    var head = [greeting(opts)];
    if (need.isRequest) {
      head.push('요청하신 ' + (topic || '내용') + '에 대해 안내드립니다.');
    } else {
      if (opts.apology) head.push('먼저 이용에 불편을 드려 죄송합니다.');
      head.push('문의하신 ' + (topic || '내용') + '에 대해 확인한 내용을 안내드립니다.');
    }
    return [head.join('\n'), findingParagraph(g, need, true), actionParagraph(g, need), guideParagraph(g), closing(opts)]
      .filter(Boolean).join('\n\n');
  }

  function bullets(arr) {
    return arr.map(function (t) { return '- ' + t; }).join('\n');
  }

  function buildDetailed(g, opts) {
    var need = needsOf(g, opts);
    var topic = topicOf(g, opts);
    var p = [];
    var head = [greeting(opts)];
    if (opts.apology && !need.isRequest) head.push('이용에 불편을 드려 죄송합니다.');
    head.push((need.isRequest ? '요청하신' : '문의하신') + ' 내용에 대해 확인한 결과를 아래와 같이 안내드립니다.');
    p.push(head.join('\n'));

    if (topic) p.push('■ 문의 내용\n- ' + topic.replace(/\s건$/, '') + (/(현상|내용)$/.test(topic) ? '' : ' 관련 문의'));
    else if (g.inquiry.length) p.push('■ 문의 내용\n' + bullets(texts(g.inquiry)));
    if (g.result.length) p.push('■ 확인 결과\n' + bullets(texts(g.result)));
    if (g.cause.length) {
      p.push('■ 원인\n' + bullets(texts(g.cause)) + (anyUncertain(g.cause) ? '\n' + UNCERTAIN_NOTE : ''));
    } else if (need.cause) p.push('■ 원인\n- ' + NEED('원인'));
    if (g.action.length) p.push('■ 조치 내용\n' + bullets(texts(g.action)));
    else if (need.action) p.push('■ 조치 내용\n- ' + NEED('조치 내용'));
    if (g.guide.length) p.push('■ 안내사항\n' + bullets(texts(g.guide)));
    p.push(closing(opts));
    return p.join('\n\n');
  }

  /* '[추가 확인 필요: …]' 표시 제거
   * names 를 주면 그 항목만, 없으면 전부 지우고, 빈 줄·빈 목록·빈 소제목(■)도 함께 정리합니다. */
  function stripPlaceholders(text, names) {
    var count = 0;
    var re = /\s*\[추가 확인 필요:\s*([^\]]*)\]/g;
    var lines = String(text || '').split('\n').map(function (line) {
      var had = false;
      var out = line.replace(re, function (m, name) {
        if (names && names.indexOf(name.trim()) < 0) return m;
        had = true; count++;
        return '';
      });
      if (!had) return line;
      out = out.replace(/\s{2,}/g, ' ').trim();
      return /^[-*•]?\s*$/.test(out) ? null : out;
    }).filter(function (l) { return l !== null; });

    // 내용이 없어진 '■ 소제목' 제거
    var res = [];
    for (var i = 0; i < lines.length; i++) {
      if (/^■/.test(lines[i])) {
        var next = lines[i + 1];
        if (next === undefined || next.trim() === '' || /^■/.test(next)) continue;
      }
      res.push(lines[i]);
    }
    return { text: res.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removed: count };
  }

  function buildReply(items, opts) {
    opts = opts || {};
    var g = group(items || [], opts);
    var fmt = opts.format || 'polite';
    var text = fmt === 'concise' ? buildConcise(g, opts)
      : fmt === 'detailed' ? buildDetailed(g, opts)
        : buildPolite(g, opts);

    // '필요 없음'으로 지정한 항목은 표시하지 않음
    var skip = opts.skip || [];
    var skipLabels = CATEGORIES.filter(function (c) { return skip.indexOf(c.id) >= 0; })
      .map(function (c) { return c.label; });
    if (skipLabels.length) text = stripPlaceholders(text, skipLabels).text;

    var need = needsOf(g, opts);
    var missingIds = CATEGORIES.filter(function (c) { return need[c.id]; }).map(function (c) { return c.id; });
    var missing = missingIds.map(function (id) { return LABEL[id]; });
    return {
      text: text,
      missing: missing,
      missingIds: missingIds,
      uncertainCount: (items || []).filter(function (i) { return i.include && i.uncertain; }).length,
      internalCount: (items || []).filter(function (i) { return i.include && i.internal; }).length,
      counts: CATEGORIES.reduce(function (acc, c) { acc[c.id] = g[c.id].length; return acc; }, {})
    };
  }

  var api = {
    CATEGORIES: CATEGORIES,
    LABEL: LABEL,
    splitSentences: splitSentences,
    classify: classify,
    analyze: analyze,
    polishSentence: polishSentence,
    inquiryTopic: inquiryTopic,
    toFormal: toFormal,
    buildReply: buildReply,
    stripPlaceholders: stripPlaceholders
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.ReplyEngine = api;
})(typeof window !== 'undefined' ? window : this);
