// API 오류: 상태 코드 + 코드 + 화면에 보여줄 한국어 메시지
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

module.exports = { ApiError };
