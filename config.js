// 교내 상벌점제 시스템 연결 설정 (브라우저에 공개되는 파일입니다)
// - 여기에는 Project URL과 Publishable(anon) key만 넣습니다. service_role / secret 키는 절대 넣지 마세요.
// - 두 값을 비우면 데모 모드(가짜 데이터)로 열립니다.
// - Project URL을 바꾸면 index.html 위쪽 Content-Security-Policy의 connect-src 주소도 함께 바꿔야 합니다.
window.SCHOOL_POINTS_CONFIG = {
  SUPABASE_URL: "https://ktxynswiraimetshfcal.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_m-mkN1zNJX9QoNu2i5ln0A_YgfXDZnz"
};
