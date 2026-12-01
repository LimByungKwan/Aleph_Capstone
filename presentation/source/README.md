# SceneWalk AI 최종 발표자료 원본

- `deck.html` — 슬라이드 원본 (1920×1080, `<section class="slide">` 하나가 한 장, 16장)
- `img/` — 스크린샷 (시연 영상에서 뽑은 장면 + 로컬 실행 화면 캡처)
- `pdf.mjs` — PDF 생성 스크립트 (playwright-core + 설치된 Chrome)

PDF는 저장소에 올리지 않고 아래 방법으로 다시 만든다 (글자 하나만 바꿔도 PDF 전체가 다시 커밋되기 때문).

## PDF 만들기

**방법 A (간단)** — `deck.html`을 Chrome으로 열고 인쇄 → 대상 "PDF로 저장", 여백 "없음", "배경 그래픽" 체크

**방법 B (스크립트)** — 저장소 밖 빈 폴더에서 `npm i playwright-core@1.49.1` 후

```powershell
node pdf.mjs "C:/.../presentation/source/deck.html" "C:/.../SceneWalkAI_최종발표.pdf"
```

콘솔에 넘침 검사 결과가 나온다. `[]`면 넘친 슬라이드 없음. 폰트(Pretendard)는 CDN에서 받으므로 인터넷 연결 필요.

## 내용 규칙

- 수치는 README · docs/팀원_역할_기여.md · portfolio-log/ · docs/jm-security-checklist.md에 있는 것만. 슬라이드 아래 `.foot`에 근거 파일을 적어 둠
- 배포 AI 서버는 규칙 엔진이 기본, LLM은 꺼진 선택 옵션
- TourAPI·카카오 실제 관광지 추천(`ai/app/real_places.py`)은 미연결 프로토타입 → "향후 계획"에만
- 팀원 4명 비중을 비슷하게 유지, 커밋 수는 넣지 않음
